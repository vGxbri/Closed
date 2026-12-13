/**
 * Detalle de premio
 * Vista completa de un premio con medios, comentarios y reacciones.
 */
import { Ionicons } from "@expo/vector-icons";
import { useEvent } from "expo";
import { useFocusEffect } from "expo-router/react-navigation";
import { useAudioPlayer, useAudioPlayerStatus } from "expo-audio";
import { BlurTargetView } from "expo-blur";
import * as DocumentPicker from "expo-document-picker";
import * as Haptics from "expo-haptics";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useVideoPlayer, VideoView } from "expo-video";
import React, { useCallback, useEffect, useState } from "react";
import {
  Modal,
  Pressable,
  TextInput as RNTextInput,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import SquircleView from "react-native-fast-squircle";
import { Text, useTheme } from "react-native-paper";
import ReanimatedAnimated, {
  FadeIn,
  FadeInDown,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  AwardRowSeparator,
  AwardSection,
  formatTimeLeft,
} from "@/components/award/AwardRows";
import { BottomSheetModal } from "@/components/ui/BottomSheetModal";
import { ConfirmDialog, DialogType } from "@/components/ui/ConfirmDialog";
import { CTAButton } from "@/components/ui/CTAButton";
import { DateTimeRow } from "@/components/ui/DateTimeRow";
import { FloatingTopBar, TOP_BAR_HEIGHT } from "@/components/ui/FloatingTopBar";
import { MemberSelectMenu } from "@/components/ui/MemberSelectMenu";
import { useSnackbar } from "@/components/ui/SnackbarContext";
import { StatusView } from "@/components/ui/StatusView";
import { StepTitle } from "@/components/ui/StepTitle";
import { getAvatarSeed, UserAvatar } from "@/components/ui/UserAvatar";
import { ViewerButton } from "@/components/ui/ViewerGlass";
import { useWidgetTone, WidgetWatermark } from "@/components/widgets/visuals";
import { useAuth, useGroup } from "@/hooks";
import { useRemoteMediaAvailable } from "@/hooks/useRemoteMediaAvailable";
import { getMemberAvatarUrl, getMemberDisplayName } from "@/lib/memberProfile";
import { isCached, useCachedState } from "@/lib/queryCache";
import { realtimeChannel } from "@/lib/realtime";
import { supabase } from "@/lib/supabase";
import { awardsService } from "@/services";
import { AwardWithNominees, NomineeWithProfile } from "@/types/database";
import { formatDate as formatLocaleDate } from "@/lib/format";
import { getErrorMessage } from "@/lib/errors";
import { t } from "@/lib/i18n";

const formatDate = (dateString: string) => {
  if (!dateString) return "";
  return formatLocaleDate(dateString, {
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
  });
};

export default function AwardDetailScreen() {
  const { id, groupId } = useLocalSearchParams<{
    id: string;
    groupId: string;
  }>();
  const router = useRouter();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { showSnackbar } = useSnackbar();
  const amber = useWidgetTone("amber");
  const neutralFill = theme.dark
    ? "rgba(255,255,255,0.08)"
    : "rgba(0,0,0,0.05)";

  const { isAdmin, group } = useGroup(groupId);
  const { user } = useAuth();

  // Si el premio ya se abrió antes, se pinta al momento y se refresca por detrás
  const [award, setAward] = useCachedState<AwardWithNominees | null>(
    `award:${id}`,
    null,
  );
  const [loading, setLoading] = useState(() => !isCached(`award:${id}`));
  const [actionLoading, setActionLoading] = useState(false);

  const [myVote, setMyVote] = useCachedState<string | null>(
    `award-vote:${id}`,
    null,
  );
  const backgroundRef = React.useRef(null);

  const [dialogConfig, setDialogConfig] = useState<{
    visible: boolean;
    title: string;
    message: string;
    type: DialogType;
    confirmText?: string;
    cancelText?: string;
    onConfirm?: () => void;
    showCancel?: boolean;
  }>({
    visible: false,
    title: "",
    message: "",
    type: "info",
    onConfirm: () => {},
    showCancel: true,
  });

  const hideDialog = () =>
    setDialogConfig((prev) => ({ ...prev, visible: false }));

  const [showStartVotingModal, setShowStartVotingModal] = useState(false);
  const [selectedImage, setSelectedImage] = useState<string | null>(null);

  const [showAudioTitleModal, setShowAudioTitleModal] = useState(false);
  const [tempAudio, setTempAudio] = useState<{
    uri: string;
    mimeType?: string;
    name: string;
  } | null>(null);

  const [showTextModal, setShowTextModal] = useState(false);

  const fetchAward = React.useCallback(async () => {
    try {
      const data = await awardsService.getAwardById(id);
      setAward(data);

      if (data) {
        if (data.status === "voting" && data.voting_end_at) {
          const endDate = new Date(data.voting_end_at);
          if (new Date() > endDate) {
            await awardsService.checkExpiration(id);
            const updated = await awardsService.getAwardById(id);
            setAward(updated);
            if (updated && updated.status === "completed") {
              showSnackbar(t("award.votingEnded"), "info");
            }
          }
        }

        const vote = await awardsService.getMyVote(id);
        setMyVote(vote);
      }
    } catch {
      showSnackbar(t("award.loadFailed"), "error");
    } finally {
      setLoading(false);
    }
  }, [id, setAward, setMyVote, showSnackbar]);

  useFocusEffect(
    useCallback(() => {
      fetchAward();
    }, [fetchAward]),
  );

  useEffect(() => {
    if (!id || !user) return;

    const channel = realtimeChannel(`award_room:${id}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "awards",
          filter: `id=eq.${id}`,
        },
        (payload: any) => {
          setAward((current) =>
            current ? { ...current, ...payload.new } : null,
          );
        },
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "nominees",
          filter: `award_id=eq.${id}`,
        },
        (payload: any) => {
          setAward((current) => {
            if (!current) return null;
            const updatedNominees = current.nominees.map((n) =>
              n.id === payload.new.id ? { ...n, ...payload.new } : n,
            );
            return {
              ...current,
              nominees: updatedNominees.sort((a, b) =>
                a.created_at.localeCompare(b.created_at),
              ),
            };
          });
        },
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "nominees",
          filter: `award_id=eq.${id}`,
        },
        (payload: any) => {
          // Inserción/borrado: recargar para traer perfiles o quitar nominados bien
          if (
            payload.eventType === "INSERT" ||
            payload.eventType === "DELETE"
          ) {
            fetchAward();
          }
        },
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "votes",
          filter: `award_id=eq.${id}`,
        },
        (payload: any) => {
          fetchAward();

          if (payload.new && (payload.new as any).voter_id === user.id) {
            setMyVote((payload.new as any).nominee_id);
          } else if (payload.eventType === "DELETE") {
            awardsService.getMyVote(id).then(setMyVote);
          }
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [id, user, fetchAward, setAward, setMyVote]);

  const [showManageNomineesModal, setShowManageNomineesModal] = useState(false);
  const [selectedNomineeIds, setSelectedNomineeIds] = useState<string[]>([]);

  const openManageNomineesModal = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setSelectedNomineeIds(award?.nominees.map((n) => n.user_id) || []);
    setShowManageNomineesModal(true);
  };

  const handleUpdateNomineesList = async () => {
    try {
      setActionLoading(true);
      const currentIds = award?.nominees.map((n) => n.user_id) || [];
      const toRemove =
        award?.nominees.filter(
          (n) => !selectedNomineeIds.includes(n.user_id),
        ) || [];
      const toAdd = selectedNomineeIds.filter((id) => !currentIds.includes(id));

      for (const n of toRemove) await awardsService.removeNominee(n.id);
      for (const uid of toAdd) await awardsService.addNominee(award!.id, uid);

      await fetchAward();
      setShowManageNomineesModal(false);
      showSnackbar(t("award.nomineesUpdated"), "success");
    } catch {
      showSnackbar(t("award.nomineesUpdateFailed"), "error");
    } finally {
      setActionLoading(false);
    }
  };

  const handleDeleteNomination = async (nomineeId: string) => {
    setDialogConfig({
      visible: true,
      title: t("award.removeNomination.title"),
      message: t("award.removeNomination.message"),
      type: "error",
      confirmText: t("common.delete"),
      onConfirm: async () => {
        try {
          setActionLoading(true);
          await awardsService.removeNominee(nomineeId);
          await fetchAward();
          showSnackbar(t("award.removeNomination.done"), "success");
        } catch {
          showSnackbar(t("award.removeNomination.failed"), "error");
        } finally {
          setActionLoading(false);
        }
      },
    });
  };

  const handleStartVoting = async (
    deadlineMode: "24h" | "48h" | "1w" | "custom",
    customDate: string,
    customTime: string,
  ) => {
    if (!award) return;

    let deadlineDate: Date | undefined;

    try {
      if (deadlineMode === "24h") {
        deadlineDate = new Date(Date.now() + 24 * 60 * 60 * 1000);
      } else if (deadlineMode === "48h") {
        deadlineDate = new Date(Date.now() + 48 * 60 * 60 * 1000);
      } else if (deadlineMode === "1w") {
        deadlineDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
      } else if (deadlineMode === "custom") {
        const [datePart, timePart] = [customDate, customTime];
        const [day, month, year] = datePart.split("/").map(Number);
        const [hour, minute] = timePart.split(":").map(Number);

        if (!day || !month || !year || isNaN(hour) || isNaN(minute)) {
          showSnackbar(t("award.invalidDate"), "error");
          return;
        }

        deadlineDate = new Date(year, month - 1, day, hour, minute);

        if (deadlineDate <= new Date()) {
          showSnackbar(t("award.dateMustBeFuture"), "error");
          return;
        }
      }

      setActionLoading(true);

      if (award.nominees.length < 2) {
        showSnackbar(t("award.needTwoCandidates"), "error");
        return;
      }

      await awardsService.updateAwardStatus(
        award.id,
        "voting",
        deadlineDate?.toISOString(),
      );

      setShowStartVotingModal(false);
      fetchAward();
    } catch {
      showSnackbar(t("award.startFailed"), "error");
    } finally {
      setActionLoading(false);
    }
  };

  const handleVote = async (nomineeId: string) => {
    if (!award) return;

    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

    try {
      setActionLoading(true);

      if (myVote === nomineeId) {
        if (award.voting_settings?.allow_vote_change) {
          await awardsService.removeVote(award.id);
          setMyVote(null);
          // Esperar triggers de BD antes de refrescar conteos
          setTimeout(() => fetchAward(), 500);
          showSnackbar(t("award.voteRemoved"), "success");
        }
        return;
      }

      await awardsService.vote(award.id, nomineeId);
      setMyVote(nomineeId);
      setTimeout(() => fetchAward(), 500);

      if (myVote) {
        showSnackbar(t("award.voteChanged"), "success");
      } else {
        showSnackbar(t("award.voteRegistered"), "success");
      }
    } catch (error: any) {
      showSnackbar(getErrorMessage(error, t("award.voteFailed")), "error");
    } finally {
      setActionLoading(false);
    }
  };

  const handleFinishVoting = async () => {
    if (!award) return;

    setDialogConfig({
      visible: true,
      title: t("award.finish.title"),
      message: t("award.finish.message"),
      type: "confirm",
      confirmText: t("award.finish.confirm"),
      onConfirm: async () => {
        try {
          setActionLoading(true);
          await awardsService.declareWinner(award.id);
          fetchAward();
        } catch (error: any) {
          showSnackbar(
            getErrorMessage(error, t("award.finishFailed")),
            "error",
          );
        } finally {
          setActionLoading(false);
        }
      },
    });
  };

  const handleRevealWinner = async () => {
    if (!award) return;

    setDialogConfig({
      visible: true,
      title: t("award.reveal.title"),
      message: t("award.reveal.message"),
      type: "confirm",
      confirmText: t("award.reveal.confirm"),
      onConfirm: async () => {
        try {
          setActionLoading(true);
          await awardsService.revealWinner(award.id);
          fetchAward();
        } catch {
          showSnackbar(t("award.reveal.failed"), "error");
        } finally {
          setActionLoading(false);
        }
      },
    });
  };

  const handleDelete = async () => {
    if (!award) return;

    setDialogConfig({
      visible: true,
      title: t("award.delete.title"),
      message: t("award.delete.message"),
      type: "error",
      confirmText: t("common.delete"),
      onConfirm: async () => {
        try {
          setActionLoading(true);
          await awardsService.deleteAward(award.id);
          router.back();
        } catch {
          showSnackbar(t("award.delete.failed"), "error");
        }
      },
    });
  };

  const handleAddNomineeWithPhoto = async () => {
    if (!award || !user) return;

    if (award.vote_type === "text") {
      setShowTextModal(true);
      return;
    }

    try {
      const isVideo = award.vote_type === "video";
      const isAudio = award.vote_type === "audio";

      let uri: string | undefined;
      let mimeType: string | undefined;
      let fileName: string | undefined;

      if (isAudio) {
        const docResult = await DocumentPicker.getDocumentAsync({
          type: "*/*", // Evitar problemas de MIME en Android
          copyToCacheDirectory: true,
        });

        if (docResult.canceled) return;

        const asset = docResult.assets[0];
        const assetNameLower = asset.name.toLowerCase();
        const validAudioExtensions = [
          ".mp3",
          ".wav",
          ".m4a",
          ".aac",
          ".flac",
          ".ogg",
          ".wma",
        ];

        if (!validAudioExtensions.some((ext) => assetNameLower.endsWith(ext))) {
          showSnackbar(t("award.invalidAudio"), "error");
          return;
        }

        uri = asset.uri;
        mimeType = asset.mimeType;
        fileName = asset.name;

        setTempAudio({ uri, mimeType, name: fileName });
        setShowAudioTitleModal(true);
        return;
      } else {
        const result = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: isVideo ? ["videos"] : ["images"],
          allowsEditing: false,
          quality: 0.8,
        });
        if (result.canceled) return;
        uri = result.assets[0].uri;
        mimeType = result.assets[0].mimeType;
        fileName = result.assets[0].fileName || undefined;
      }

      setActionLoading(true);

      const publicUrl = await awardsService.uploadNomineeMedia(
        award.id,
        uri!,
        mimeType,
        fileName,
      );

      await awardsService.addNominee(award.id, user.id, undefined, publicUrl);

      showSnackbar(
        isVideo ? t("award.videoAdded") : t("award.photoAdded"),
        "success",
      );
      fetchAward();
    } catch (error: any) {
      showSnackbar(getErrorMessage(error, t("award.uploadFailed")), "error");
    } finally {
      setActionLoading(false);
    }
  };

  const handleSubmitAudioNomination = async (title: string) => {
    if (!tempAudio || !award || !user) return;
    if (!title.trim()) {
      showSnackbar(t("award.audioTitleRequired"), "error");
      return;
    }

    try {
      setActionLoading(true);
      const publicUrl = await awardsService.uploadNomineeMedia(
        award.id,
        tempAudio.uri,
        tempAudio.mimeType,
        tempAudio.name,
      );

      await awardsService.addNominee(award.id, user.id, title, publicUrl);

      showSnackbar(t("award.audioAdded"), "success");
      setShowAudioTitleModal(false);
      setTempAudio(null);
      fetchAward();
    } catch (error: any) {
      showSnackbar(getErrorMessage(error), "error");
    } finally {
      setActionLoading(false);
    }
  };

  const handleSubmitTextNomination = async (text: string) => {
    if (!text.trim() || !award || !user) return;

    try {
      setActionLoading(true);
      await awardsService.addNominee(award.id, user.id, undefined, text);
      showSnackbar(t("award.textAdded"), "success");
      setShowTextModal(false);
      fetchAward();
    } catch (error: any) {
      showSnackbar(getErrorMessage(error), "error");
    } finally {
      setActionLoading(false);
    }
  };

  // Deja sitio a la barra flotante, que va por encima del contenido
  const contentTop = insets.top + TOP_BAR_HEIGHT;

  if (loading) {
    const block = theme.colors.surfaceVariant;

    return (
      <>
        <Stack.Screen options={{ headerShown: false }} />
        <View
          style={[
            styles.container,
            { backgroundColor: theme.colors.background },
          ]}
        >
          <ReanimatedAnimated.View
            entering={FadeIn.duration(400)}
            style={[styles.content, { paddingTop: contentTop + 24 }]}
          >
            <View style={[styles.skeletonTitle, { backgroundColor: block }]} />
            <View
              style={[
                styles.skeletonTitle,
                styles.skeletonTitleShort,
                { backgroundColor: block },
              ]}
            />
            <View style={[styles.skeletonCard, { backgroundColor: block }]} />
            <View style={[styles.skeletonGroup, { backgroundColor: block }]} />
          </ReanimatedAnimated.View>
          <FloatingTopBar onBack={() => router.back()} />
        </View>
      </>
    );
  }

  if (!award) {
    return (
      <>
        <Stack.Screen options={{ headerShown: false }} />
        <StatusView
          icon="trophy-outline"
          color={theme.colors.onSurfaceVariant}
          title={t("award.notFound.title")}
          message={t("award.notFound.message")}
          onClose={() => router.back()}
        >
          <CTAButton
            title={t("common.goBack")}
            iconName="arrow-back"
            onPress={() => router.back()}
          />
        </StatusView>
      </>
    );
  }

  const totalVotes = award.nominees.reduce(
    (acc, curr) => acc + (curr.vote_count || 0),
    0,
  );
  const winner = award.nominees.find((n) => n.is_winner);
  const isCompleted = award.status === "completed";
  const isVoting = award.status === "voting";
  const isDraft = award.status === "draft";

  // Nombre y avatar de cada nominado tal como se ven en este grupo
  const nomineeProfile = (nominee: NomineeWithProfile) => {
    const member = group?.members.find((m) => m.user_id === nominee.user_id);
    return {
      name: member
        ? getMemberDisplayName(member)
        : nominee.user?.display_name || t("common.someone"),
      avatar: member
        ? getMemberAvatarUrl(member)
        : (nominee.user?.avatar_url ?? null),
    };
  };

  const titleAccent = isVoting
    ? t("award.accent.voting")
    : award.status === "nominations"
      ? t("award.accent.nominations")
      : isCompleted
        ? !award.winner_id
          ? t("award.accent.void")
          : award.is_revealed
            ? t("award.accent.withWinner")
            : t("award.accent.toReveal")
        : t("award.accent.draft");

  // Resumen del estado, como la tarjeta de saldo en gastos
  const summary = (() => {
    if (isVoting) {
      return {
        label: t("time.votingOpen"),
        accent: true,
        value: formatTimeLeft(award.voting_end_at) ?? t("award.noDeadline"),
        detail: [
          t("award.votes", { count: totalVotes }),
          award.voting_end_at
            ? t("award.closesOn", { date: formatDate(award.voting_end_at) })
            : null,
        ]
          .filter(Boolean)
          .join(" · "),
      };
    }
    if (isCompleted) {
      if (!award.winner_id || !winner) {
        return {
          label: t("award.result"),
          accent: false,
          value: t("award.void"),
          detail: t("award.notEnoughVotes"),
        };
      }
      if (!award.is_revealed) {
        return {
          label: t("award.winner"),
          accent: true,
          value: t("award.toReveal"),
          detail: isAdmin
            ? t("award.revealFromAdmin")
            : t("award.adminWillReveal"),
        };
      }
      return {
        label: t("award.winner"),
        accent: true,
        value: nomineeProfile(winner).name,
        detail: t("award.winnerVotes", {
          count: winner.vote_count ?? 0,
          total: totalVotes,
        }),
      };
    }
    const count = award.nominees.length;
    return {
      label: t("award.nominees"),
      accent: false,
      value: String(count),
      detail:
        award.status === "nominations"
          ? (formatTimeLeft(award.nominations_end_at) ??
            t("award.nominationsOpen"))
          : count < 2
            ? t("award.needTwoToOpen")
            : isAdmin
              ? t("award.canOpenVoting")
              : t("award.votingNotStarted"),
    };
  })();

  const nomineesTitle =
    award.vote_type === "person"
      ? t("award.nominees")
      : award.vote_type === "photo"
        ? t("award.titles.photo")
        : award.vote_type === "video"
          ? t("award.titles.video")
          : award.vote_type === "audio"
            ? t("award.titles.audio")
            : t("award.titles.text");

  // Fila para añadir candidatos, al principio del bloque, solo en borrador
  const addRow =
    isAdmin && isDraft
      ? award.vote_type === "person"
        ? {
            icon: "person-add-outline" as const,
            title: t("award.manageNominees"),
            onPress: openManageNomineesModal,
          }
        : {
            icon: (award.vote_type === "video"
              ? "videocam-outline"
              : award.vote_type === "audio"
                ? "musical-notes-outline"
                : award.vote_type === "text"
                  ? "document-text-outline"
                  : "camera-outline") as keyof typeof Ionicons.glyphMap,
            title:
              award.vote_type === "video"
                ? t("award.addVideo")
                : award.vote_type === "audio"
                  ? t("award.addAudio")
                  : award.vote_type === "text"
                    ? t("award.addText")
                    : t("award.addPhoto"),
            onPress: handleAddNomineeWithPhoto,
          }
      : null;

  const isCurrentUserNominee =
    award.vote_type === "person" &&
    award.nominees.some((n) => n.user_id === user?.id);

  const nomineesFooter = isVoting
    ? myVote
      ? award.voting_settings?.allow_vote_change
        ? t("award.footer.votedCanChange")
        : t("award.footer.voted")
      : isCurrentUserNominee && !award.voting_settings?.nominees_can_vote
        ? t("award.footer.nominated")
        : t("award.footer.choose")
    : undefined;

  type AdminAction = {
    icon: keyof typeof Ionicons.glyphMap;
    color: string;
    title: string;
    description: string;
    destructive?: boolean;
    onPress: () => void;
  };

  const adminActions: AdminAction[] = [];
  if (isDraft) {
    adminActions.push({
      icon: "play-circle-outline",
      color: theme.colors.primary,
      title: t("award.admin.start"),
      description: t("award.admin.startDescription"),
      onPress: () => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        setShowStartVotingModal(true);
      },
    });
  }
  if (isVoting) {
    adminActions.push({
      icon: "stop-circle-outline",
      color: theme.colors.primary,
      title: t("award.admin.finish"),
      description: t("award.admin.finishDescription"),
      onPress: handleFinishVoting,
    });
  }
  if (isCompleted && !award.is_revealed && award.winner_id) {
    adminActions.push({
      icon: "eye-outline",
      color: theme.colors.primary,
      title: t("award.admin.reveal"),
      description: t("award.admin.revealDescription"),
      onPress: handleRevealWinner,
    });
  }
  if (isDraft || award.status === "nominations") {
    adminActions.push({
      icon: "pencil-outline",
      color: theme.colors.onSurfaceVariant,
      title: t("award.admin.edit"),
      description: t("award.admin.editDescription"),
      onPress: () => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        router.push({
          pathname: "/groups/award/edit",
          params: { id, groupId },
        } as any);
      },
    });
  }
  adminActions.push({
    icon: "trash-outline",
    color: theme.colors.error,
    title: t("award.admin.delete"),
    description: t("award.admin.deleteDescription"),
    destructive: true,
    onPress: handleDelete,
  });

  const summaryText = `${summary.label}: ${summary.value}. ${summary.detail}`;

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <BlurTargetView
        ref={backgroundRef}
        style={[styles.container, { backgroundColor: theme.colors.background }]}
      >
        <ScrollView
          contentContainerStyle={[
            styles.content,
            { paddingTop: contentTop, paddingBottom: 32 + insets.bottom },
          ]}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.titleWrapper}>
            <StepTitle
              main={award.name}
              accent={titleAccent}
              subtitle={award.description || undefined}
            />
          </View>

          {/* Resumen del estado: el icono del premio de fondo, como en el widget */}
          <ReanimatedAnimated.View entering={FadeInDown.duration(400)}>
            <SquircleView
              accessible
              accessibilityLabel={summaryText}
              style={[
                styles.summary,
                {
                  backgroundColor: theme.colors.surface,
                  borderColor: theme.colors.outlineVariant,
                },
              ]}
              cornerSmoothing={1}
            >
              <WidgetWatermark
                icon={
                  isCompleted && award.winner_id ? "trophy" : "trophy-outline"
                }
                color={amber.accent}
                emphasized={isVoting}
                size={132}
                wide
              />
              <Text
                style={[
                  styles.summaryLabel,
                  {
                    color: summary.accent
                      ? amber.text
                      : theme.colors.onSurfaceVariant,
                  },
                ]}
              >
                {summary.label}
              </Text>
              <Text
                style={[styles.summaryValue, { color: theme.colors.onSurface }]}
                numberOfLines={2}
                adjustsFontSizeToFit
              >
                {summary.value}
              </Text>
              <Text
                style={[
                  styles.summaryDetail,
                  { color: theme.colors.onSurfaceVariant },
                ]}
              >
                {summary.detail}
              </Text>
            </SquircleView>
          </ReanimatedAnimated.View>

          <AwardSection
            title={nomineesTitle}
            aside={String(award.nominees.length)}
            footer={nomineesFooter}
            delay={60}
          >
            {addRow && (
              <>
                <Pressable
                  onPress={addRow.onPress}
                  disabled={actionLoading}
                  accessibilityRole="button"
                  style={({ pressed }) => [
                    styles.row,
                    { opacity: pressed ? 0.55 : 1 },
                  ]}
                >
                  <View style={styles.rowIconSlot}>
                    <Ionicons
                      name={addRow.icon}
                      size={22}
                      color={theme.colors.primary}
                    />
                  </View>
                  <Text
                    style={[
                      styles.rowTitle,
                      styles.rowText,
                      { color: theme.colors.primary },
                    ]}
                  >
                    {addRow.title}
                  </Text>
                </Pressable>
                {award.nominees.length > 0 && <AwardRowSeparator />}
              </>
            )}

            {award.nominees.length === 0 && !addRow && (
              <View style={styles.row}>
                <Text
                  style={[
                    styles.rowSubtitle,
                    styles.rowText,
                    { color: theme.colors.onSurfaceVariant },
                  ]}
                >
                  {t("award.noNominees")}
                </Text>
              </View>
            )}

            {award.nominees.map((nominee, nomineeIndex) => {
              const { name, avatar } = nomineeProfile(nominee);
              const isWinner =
                isCompleted && nominee.is_winner && award.is_revealed;
              const isMyVote = myVote === nominee.id;
              const isSelf = nominee.user_id === user?.id;

              const isVoteDisabled =
                actionLoading ||
                (!!myVote && !award.voting_settings?.allow_vote_change) ||
                (isCurrentUserNominee &&
                  !award.voting_settings?.nominees_can_vote) ||
                (isCurrentUserNominee &&
                  isSelf &&
                  !award.voting_settings?.allow_self_vote);

              const subtitle = [
                isWinner ? t("award.winner") : null,
                award.vote_type !== "person" &&
                award.vote_type !== "audio" &&
                nominee.nomination_reason
                  ? nominee.nomination_reason
                  : null,
                !isVoting && isMyVote ? t("award.yourVote") : null,
              ]
                .filter(Boolean)
                .join(" · ");

              return (
                <React.Fragment key={nominee.id}>
                  {nomineeIndex > 0 && <AwardRowSeparator />}
                  <View style={styles.row}>
                    <UserAvatar
                      uri={avatar}
                      name={name}
                      seed={getAvatarSeed(nominee.user_id, groupId)}
                      size={36}
                    />
                    <View
                      style={styles.rowText}
                      accessible
                      accessibilityLabel={[
                        name,
                        subtitle,
                        award.is_revealed
                          ? `${nominee.vote_count} ${nominee.vote_count === 1 ? "voto" : "votos"}`
                          : null,
                      ]
                        .filter(Boolean)
                        .join(". ")}
                    >
                      <Text
                        style={[
                          styles.rowTitle,
                          { color: theme.colors.onSurface },
                        ]}
                        numberOfLines={1}
                      >
                        {name}
                      </Text>
                      {!!subtitle && (
                        <Text
                          style={[
                            styles.rowSubtitle,
                            {
                              color: isWinner
                                ? amber.text
                                : theme.colors.onSurfaceVariant,
                            },
                          ]}
                          numberOfLines={1}
                        >
                          {subtitle}
                        </Text>
                      )}
                    </View>

                    {isWinner && (
                      <Ionicons name="trophy" size={18} color={amber.text} />
                    )}

                    {award.is_revealed && (
                      <Text
                        style={[
                          styles.rowValue,
                          { color: theme.colors.onSurfaceVariant },
                        ]}
                      >
                        {nominee.vote_count}{" "}
                        {nominee.vote_count === 1 ? "voto" : "votos"}
                      </Text>
                    )}

                    {isVoting && (
                      <Pressable
                        onPress={() => handleVote(nominee.id)}
                        disabled={isVoteDisabled && !isMyVote}
                        accessibilityRole="button"
                        accessibilityLabel={
                          isMyVote
                            ? t("award.yourVoteFor", { name })
                            : t("award.voteFor", { name })
                        }
                        accessibilityState={{
                          selected: isMyVote,
                          disabled: isVoteDisabled && !isMyVote,
                        }}
                        hitSlop={6}
                        style={({ pressed }) => [
                          styles.voteButton,
                          {
                            backgroundColor: isMyVote
                              ? `${theme.colors.primary}1F`
                              : neutralFill,
                            opacity:
                              isVoteDisabled && !isMyVote
                                ? 0.4
                                : pressed
                                  ? 0.6
                                  : 1,
                          },
                        ]}
                      >
                        {isMyVote && (
                          <Ionicons
                            name="checkmark"
                            size={16}
                            color={theme.colors.primary}
                          />
                        )}
                        <Text
                          style={[
                            styles.voteText,
                            {
                              color: isMyVote
                                ? theme.colors.primary
                                : theme.colors.onSurface,
                            },
                          ]}
                        >
                          {isMyVote ? t("award.yourVote") : t("award.vote")}
                        </Text>
                      </Pressable>
                    )}

                    {isAdmin && isDraft && award.vote_type !== "person" && (
                      <Pressable
                        onPress={() => handleDeleteNomination(nominee.id)}
                        accessibilityRole="button"
                        accessibilityLabel={t("award.removeNominationOf", {
                          name,
                        })}
                        hitSlop={10}
                        style={({ pressed }) => ({
                          opacity: pressed ? 0.5 : 1,
                        })}
                      >
                        <Ionicons
                          name="trash-outline"
                          size={20}
                          color={theme.colors.error}
                        />
                      </Pressable>
                    )}
                  </View>

                  {nominee.content_url && (
                    <View style={styles.nomineeContent}>
                      {award.vote_type === "video" ? (
                        <NomineeVideo
                          uri={nominee.content_url}
                          label={t("award.watchVideoOf", { name })}
                          onOpen={() => setSelectedImage(nominee.content_url)}
                        />
                      ) : award.vote_type === "audio" ? (
                        <Pressable
                          onPress={() => setSelectedImage(nominee.content_url)}
                          accessibilityRole="button"
                          accessibilityLabel={t("award.listenAudioOf", {
                            name,
                          })}
                        >
                          <NomineeAudioPlayer
                            title={
                              nominee.nomination_reason || t("award.audio")
                            }
                          />
                        </Pressable>
                      ) : award.vote_type === "text" ? (
                        <NomineeTextCard text={nominee.content_url} />
                      ) : (
                        <Pressable
                          onPress={() => setSelectedImage(nominee.content_url)}
                          accessibilityRole="imagebutton"
                          accessibilityLabel={t("award.seePhotoOf", { name })}
                          style={styles.mediaContainer}
                        >
                          <Image
                            source={{ uri: nominee.content_url }}
                            style={styles.nomineeImage}
                            contentFit="cover"
                          />
                        </Pressable>
                      )}
                    </View>
                  )}
                </React.Fragment>
              );
            })}
          </AwardSection>

          {isAdmin && (
            <AwardSection title={t("award.administration")} delay={120}>
              {adminActions.map((action, index) => (
                <React.Fragment key={action.title}>
                  {index > 0 && <AwardRowSeparator />}
                  <Pressable
                    onPress={action.onPress}
                    disabled={actionLoading}
                    accessibilityRole="button"
                    accessibilityHint={action.description}
                    style={({ pressed }) => [
                      styles.row,
                      { opacity: pressed ? 0.55 : 1 },
                    ]}
                  >
                    <View style={styles.rowIconSlot}>
                      <Ionicons
                        name={action.icon}
                        size={22}
                        color={action.color}
                      />
                    </View>
                    <View style={styles.rowText}>
                      <Text
                        style={[
                          styles.rowTitle,
                          {
                            color: action.destructive
                              ? theme.colors.error
                              : theme.colors.onSurface,
                          },
                        ]}
                      >
                        {action.title}
                      </Text>
                      <Text
                        style={[
                          styles.rowSubtitle,
                          { color: theme.colors.onSurfaceVariant },
                        ]}
                      >
                        {action.description}
                      </Text>
                    </View>
                    {!action.destructive && (
                      <Ionicons
                        name="chevron-forward"
                        size={18}
                        color={theme.colors.onSurfaceVariant}
                      />
                    )}
                  </Pressable>
                </React.Fragment>
              ))}
            </AwardSection>
          )}
        </ScrollView>

        <FloatingTopBar onBack={() => router.back()} />
      </BlurTargetView>

      <StartVotingSheet
        visible={showStartVotingModal}
        onClose={() => setShowStartVotingModal(false)}
        onConfirm={handleStartVoting}
        award={award}
        blurTarget={backgroundRef}
      />

      <Modal
        visible={!!selectedImage}
        transparent
        animationType="fade"
        onRequestClose={() => setSelectedImage(null)}
      >
        <View style={styles.fullScreenImageContainer}>
          <View style={[contentStyles.viewerClose, { top: insets.top + 6 }]}>
            <ViewerButton
              icon="chevron-back"
              label={t("common.close")}
              onPress={() => setSelectedImage(null)}
            />
          </View>

          {award?.vote_type === "video" ? (
            <FullScreenVideoPlayer uri={selectedImage || ""} />
          ) : award?.vote_type === "audio" ? (
            <FullScreenAudioPlayer uri={selectedImage || ""} />
          ) : (
            <Image
              source={{ uri: selectedImage || undefined }}
              style={styles.fullScreenImage}
              contentFit="contain"
            />
          )}
        </View>
      </Modal>

      <TextNominationSheet
        visible={showTextModal}
        onClose={() => setShowTextModal(false)}
        onConfirm={handleSubmitTextNomination}
        actionLoading={actionLoading}
        blurTarget={backgroundRef}
      />

      <MemberSelectMenu
        visible={showManageNomineesModal}
        title={t("award.manageNomineesTitle")}
        subtitle={t("award.manageNomineesSubtitle")}
        members={group?.members || []}
        selectedIds={selectedNomineeIds}
        onSelectionChange={setSelectedNomineeIds}
        onConfirm={handleUpdateNomineesList}
        onDismiss={() => setShowManageNomineesModal(false)}
        confirmText={t("common.save")}
        loading={actionLoading}
        minSelection={2}
      />

      <AudioTitleSheet
        visible={showAudioTitleModal}
        onClose={() => setShowAudioTitleModal(false)}
        onConfirm={handleSubmitAudioNomination}
        audioFileName={tempAudio?.name || t("award.audio")}
        actionLoading={actionLoading}
        blurTarget={backgroundRef}
      />

      <ConfirmDialog
        visible={dialogConfig.visible}
        title={dialogConfig.title}
        message={dialogConfig.message}
        type={dialogConfig.type}
        confirmText={dialogConfig.confirmText}
        cancelText={dialogConfig.cancelText}
        onConfirm={dialogConfig.onConfirm}
        onCancel={hideDialog}
        showCancel={dialogConfig.showCancel}
        blurTargetRef={backgroundRef}
      />
    </>
  );
}

type Deadline = "24h" | "48h" | "1w" | "custom";

const deadlineOptions = (): { key: Deadline; label: string }[] => [
  { key: "24h", label: t("award.deadline.h24") },
  { key: "48h", label: t("award.deadline.h48") },
  { key: "1w", label: t("award.deadline.week") },
  { key: "custom", label: t("award.deadline.custom") },
];

const pad = (n: number) => String(n).padStart(2, "0");

const tomorrow = () => new Date(Date.now() + 24 * 60 * 60 * 1000);

interface SheetHeaderProps {
  title: string;
  subtitle?: string;
}

// Título y explicación de las hojas, como en el perfil del grupo
function SheetHeader({ title, subtitle }: SheetHeaderProps) {
  const theme = useTheme();

  return (
    <>
      <Text
        accessibilityRole="header"
        style={[sheetStyles.title, { color: theme.colors.onSurface }]}
      >
        {title}
      </Text>
      {subtitle && (
        <Text
          style={[
            sheetStyles.subtitle,
            { color: theme.colors.onSurfaceVariant },
          ]}
        >
          {subtitle}
        </Text>
      )}
    </>
  );
}

interface StartVotingSheetProps {
  visible: boolean;
  onClose: () => void;
  onConfirm: (mode: Deadline, customDate: string, customTime: string) => void;
  award: AwardWithNominees | null;
  blurTarget?: React.RefObject<any>;
}

// Hoja para abrir la votación: cuánto tiempo estará abierta
function StartVotingSheet({
  visible,
  onClose,
  onConfirm,
  award,
  blurTarget,
}: StartVotingSheetProps) {
  const theme = useTheme();
  const neutralFill = theme.dark
    ? "rgba(255,255,255,0.08)"
    : "rgba(0,0,0,0.05)";

  const [deadline, setDeadline] = useState<Deadline>("24h");
  const [customDate, setCustomDate] = useState(tomorrow);
  const [pickerOpen, setPickerOpen] = useState(false);

  // Cada vez que se abre, vuelve a la opción por defecto
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) {
      setDeadline("24h");
      setCustomDate(tomorrow());
      setPickerOpen(false);
    }
  }

  const count = award?.nominees.length ?? 0;
  const canStart = count >= 2;
  const noun =
    award?.vote_type === "photo"
      ? t("award.nouns.photo")
      : award?.vote_type === "video"
        ? t("award.nouns.video")
        : award?.vote_type === "audio"
          ? t("award.nouns.audio")
          : award?.vote_type === "text"
            ? t("award.nouns.text")
            : t("award.nouns.person");

  const handleStart = () => {
    onConfirm(
      deadline,
      `${pad(customDate.getDate())}/${pad(customDate.getMonth() + 1)}/${customDate.getFullYear()}`,
      `${pad(customDate.getHours())}:${pad(customDate.getMinutes())}`,
    );
    onClose();
  };

  return (
    <BottomSheetModal
      visible={visible}
      onDismiss={onClose}
      blurTarget={blurTarget}
      contentStyle={sheetStyles.content}
      // Girar la rueda de fecha hacia abajo arrastraría la hoja
      dragEnabled={!(deadline === "custom" && pickerOpen)}
    >
      <SheetHeader
        title={t("award.openVoting")}
        subtitle={
          canStart
            ? t("award.openVotingHint")
            : t("award.startNeedsTwo", { noun, count })
        }
      />

      {canStart && (
        <View style={[sheetStyles.group, { backgroundColor: neutralFill }]}>
          {deadlineOptions().map((option, index) => {
            const selected = deadline === option.key;
            return (
              <React.Fragment key={option.key}>
                {index > 0 && <AwardRowSeparator inset={16} />}
                <Pressable
                  onPress={() => {
                    Haptics.selectionAsync();
                    setDeadline(option.key);
                  }}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: selected }}
                  style={({ pressed }) => [
                    sheetStyles.row,
                    { opacity: pressed ? 0.55 : 1 },
                  ]}
                >
                  <Text
                    style={[
                      sheetStyles.rowTitle,
                      { color: theme.colors.onSurface },
                    ]}
                  >
                    {option.label}
                  </Text>
                  {selected && (
                    <Ionicons
                      name="checkmark"
                      size={22}
                      color={theme.colors.primary}
                    />
                  )}
                </Pressable>
              </React.Fragment>
            );
          })}
          {deadline === "custom" && (
            <>
              <AwardRowSeparator inset={16} />
              <DateTimeRow
                label={t("award.closes")}
                value={customDate}
                onChange={setCustomDate}
                expanded={pickerOpen}
                onToggle={() => setPickerOpen((prev) => !prev)}
                minimumDate={new Date()}
              />
            </>
          )}
        </View>
      )}

      <View style={sheetStyles.actions}>
        {canStart ? (
          <CTAButton
            title={t("award.openVoting")}
            iconName="play"
            onPress={handleStart}
          />
        ) : (
          <CTAButton
            title={t("common.gotIt")}
            iconName="checkmark"
            onPress={onClose}
            backgroundColor={theme.colors.surfaceVariant}
            textColor={theme.colors.onSurface}
          />
        )}
      </View>
    </BottomSheetModal>
  );
}

interface TextSheetProps {
  visible: boolean;
  onClose: () => void;
  onConfirm: (text: string) => void;
  actionLoading: boolean;
  blurTarget?: React.RefObject<any>;
}

// Hoja para nominar un texto
function TextNominationSheet({
  visible,
  onClose,
  onConfirm,
  actionLoading,
  blurTarget,
}: TextSheetProps) {
  const theme = useTheme();
  const neutralFill = theme.dark
    ? "rgba(255,255,255,0.08)"
    : "rgba(0,0,0,0.05)";
  const [text, setText] = useState("");

  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) setText("");
  }

  const canSubmit = text.trim().length > 0;

  return (
    <BottomSheetModal
      visible={visible}
      onDismiss={onClose}
      blurTarget={blurTarget}
      contentStyle={sheetStyles.content}
    >
      <SheetHeader
        title={t("award.addText")}
        subtitle={t("award.addTextHint")}
      />
      <View style={[sheetStyles.group, { backgroundColor: neutralFill }]}>
        <RNTextInput
          accessibilityLabel={t("award.text")}
          placeholder={t("common.writeHere")}
          placeholderTextColor={theme.colors.onSurfaceVariant}
          value={text}
          onChangeText={setText}
          multiline
          autoFocus
          maxLength={500}
          selectionColor={theme.colors.primary}
          style={[sheetStyles.textArea, { color: theme.colors.onSurface }]}
        />
      </View>
      <Text
        style={[sheetStyles.counter, { color: theme.colors.onSurfaceVariant }]}
      >
        {text.length} de 500
      </Text>
      <View style={sheetStyles.actions}>
        <CTAButton
          title={t("award.addText")}
          loadingText={t("common.adding")}
          iconName="add"
          onPress={() => onConfirm(text)}
          loading={actionLoading}
          disabled={!canSubmit}
          backgroundColor={
            canSubmit ? theme.colors.primary : theme.colors.surfaceVariant
          }
          textColor={
            canSubmit ? theme.colors.onPrimary : theme.colors.onSurfaceVariant
          }
        />
      </View>
    </BottomSheetModal>
  );
}

interface AudioSheetProps {
  visible: boolean;
  onClose: () => void;
  onConfirm: (title: string) => void;
  audioFileName: string;
  actionLoading: boolean;
  blurTarget?: React.RefObject<any>;
}

// Hoja para poner título a un audio antes de subirlo
function AudioTitleSheet({
  visible,
  onClose,
  onConfirm,
  audioFileName,
  actionLoading,
  blurTarget,
}: AudioSheetProps) {
  const theme = useTheme();
  const neutralFill = theme.dark
    ? "rgba(255,255,255,0.08)"
    : "rgba(0,0,0,0.05)";
  const [title, setTitle] = useState("");

  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) setTitle("");
  }

  const canSubmit = title.trim().length > 0;

  return (
    <BottomSheetModal
      visible={visible}
      onDismiss={onClose}
      blurTarget={blurTarget}
      contentStyle={sheetStyles.content}
    >
      <SheetHeader title={t("award.audioTitle")} subtitle={audioFileName} />
      <View style={[sheetStyles.group, { backgroundColor: neutralFill }]}>
        <RNTextInput
          accessibilityLabel={t("award.audioTitle")}
          placeholder={t("award.audioTitlePlaceholder")}
          placeholderTextColor={theme.colors.onSurfaceVariant}
          value={title}
          onChangeText={setTitle}
          autoFocus
          maxLength={60}
          returnKeyType="done"
          onSubmitEditing={() => canSubmit && onConfirm(title)}
          selectionColor={theme.colors.primary}
          style={[sheetStyles.input, { color: theme.colors.onSurface }]}
        />
      </View>
      <View style={sheetStyles.actions}>
        <CTAButton
          title={t("award.uploadAudio")}
          loadingText={t("common.uploading")}
          iconName="arrow-up"
          onPress={() => onConfirm(title)}
          loading={actionLoading}
          disabled={!canSubmit}
          backgroundColor={
            canSubmit ? theme.colors.primary : theme.colors.surfaceVariant
          }
          textColor={
            canSubmit ? theme.colors.onPrimary : theme.colors.onSurfaceVariant
          }
        />
      </View>
    </BottomSheetModal>
  );
}

const sheetStyles = StyleSheet.create({
  content: {
    paddingHorizontal: 16,
    paddingBottom: 34,
  },
  title: {
    fontFamily: "Archivo-Bold",
    fontSize: 20,
    lineHeight: 25,
    paddingHorizontal: 6,
    paddingTop: 4,
  },
  subtitle: {
    fontFamily: "Archivo-Regular",
    fontSize: 14,
    lineHeight: 19,
    paddingHorizontal: 6,
    marginTop: 4,
  },
  group: {
    borderRadius: 22,
    overflow: "hidden",
    marginTop: 14,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 52,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  rowTitle: {
    flex: 1,
    fontFamily: "Archivo-SemiBold",
    fontSize: 16,
  },
  input: {
    fontFamily: "Archivo-Regular",
    fontSize: 16,
    paddingHorizontal: 16,
    paddingVertical: 16,
  },
  textArea: {
    fontFamily: "Archivo-Regular",
    fontSize: 16,
    lineHeight: 22,
    minHeight: 120,
    maxHeight: 220,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 14,
    textAlignVertical: "top",
  },
  counter: {
    fontFamily: "Archivo-Regular",
    fontSize: 13,
    textAlign: "right",
    marginTop: 6,
    marginHorizontal: 6,
  },
  actions: {
    marginTop: 20,
  },
});

// Vídeo del nominado dentro de su fila. Si el archivo ya no está en el bucket
// no se crea el reproductor (evita los avisos de expo-video) y sale un aviso.
function NomineeVideo({
  uri,
  label,
  onOpen,
}: {
  uri: string;
  label: string;
  onOpen: () => void;
}) {
  const availability = useRemoteMediaAvailable(uri);
  const [failed, setFailed] = useState(false);
  const markFailed = useCallback(() => setFailed(true), []);

  if (availability === "missing" || failed) return <VideoUnavailable />;

  return (
    <Pressable
      onPress={onOpen}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={styles.mediaContainer}
    >
      <View style={contentStyles.video}>
        {availability === "available" && (
          <NomineeVideoPreview uri={uri} onError={markFailed} />
        )}
        <View style={contentStyles.videoOverlay} pointerEvents="none">
          <Ionicons name="play-circle" size={44} color="#fff" />
        </View>
      </View>
    </Pressable>
  );
}

// Vista previa sin sonido y en bucle
function NomineeVideoPreview({
  uri,
  onError,
}: {
  uri: string;
  onError: () => void;
}) {
  const player = useVideoPlayer(uri, (player) => {
    player.muted = true;
    player.loop = true;
  });
  const { status } = useEvent(player, "statusChange", {
    status: player.status,
  });

  useEffect(() => {
    if (status === "error") onError();
  }, [status, onError]);

  return (
    <VideoView
      player={player}
      style={StyleSheet.absoluteFill}
      contentFit="cover"
      nativeControls={false}
    />
  );
}

function VideoUnavailable() {
  const theme = useTheme();
  const neutralFill = theme.dark
    ? "rgba(255,255,255,0.08)"
    : "rgba(0,0,0,0.05)";

  return (
    <View
      style={[contentStyles.videoMissing, { backgroundColor: neutralFill }]}
      accessible
      accessibilityLabel={t("media.videoUnavailable")}
    >
      <Ionicons
        name="videocam-off-outline"
        size={28}
        color={theme.colors.onSurfaceVariant}
      />
      <Text
        style={[
          contentStyles.videoMissingText,
          { color: theme.colors.onSurfaceVariant },
        ]}
      >
        {t("media.videoUnavailable")}
      </Text>
    </View>
  );
}

function FullScreenVideoPlayer({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (player) => {
    player.play();
    player.loop = true;
  });
  const { status } = useEvent(player, "statusChange", {
    status: player.status,
  });

  if (status === "error") {
    return (
      <View style={contentStyles.viewerError}>
        <Ionicons
          name="videocam-off-outline"
          size={56}
          color="rgba(255,255,255,0.5)"
        />
        <Text style={contentStyles.viewerErrorText}>
          {t("media.videoLoadFailed")}
        </Text>
      </View>
    );
  }

  return (
    <VideoView
      player={player}
      style={contentStyles.fullScreen}
      contentFit="contain"
      allowsPictureInPicture
      fullscreenOptions={{ enable: true }}
    />
  );
}

// Audio del nominado: ficha con el botón de reproducir y una onda decorativa
function NomineeAudioPlayer({ title }: { title?: string }) {
  const theme = useTheme();
  const amber = useWidgetTone("amber");
  const neutralFill = theme.dark
    ? "rgba(255,255,255,0.08)"
    : "rgba(0,0,0,0.05)";

  return (
    <View style={[contentStyles.audio, { backgroundColor: neutralFill }]}>
      <View
        style={[
          contentStyles.audioPlay,
          { backgroundColor: `${amber.accent}1F` },
        ]}
      >
        <Ionicons
          name="play"
          size={20}
          color={amber.text}
          style={contentStyles.playIcon}
        />
      </View>
      <View style={contentStyles.audioText}>
        <Text
          style={[contentStyles.audioTitle, { color: theme.colors.onSurface }]}
          numberOfLines={1}
        >
          {title || t("award.audio")}
        </Text>
        <View
          style={contentStyles.wave}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          {[8, 14, 6, 16, 10, 7, 12, 9, 15, 6, 12, 9, 14, 8, 11, 6].map(
            (height, index) => (
              <View
                key={index}
                style={[
                  contentStyles.waveBar,
                  { height, backgroundColor: theme.colors.onSurfaceVariant },
                ]}
              />
            ),
          )}
        </View>
      </View>
    </View>
  );
}

function FullScreenAudioPlayer({ uri }: { uri: string }) {
  const player = useAudioPlayer(uri || null);
  const status = useAudioPlayerStatus(player);

  const togglePlay = () => {
    if (status.playing) player.pause();
    else player.play();
  };

  const seconds = (value?: number) => {
    const total = Math.floor(value ?? 0);
    return `${Math.floor(total / 60)}:${pad(total % 60)}`;
  };

  return (
    <View style={contentStyles.audioFull}>
      <Ionicons
        name="musical-notes"
        size={96}
        color="rgba(255,255,255,0.4)"
        style={contentStyles.audioFullIcon}
      />
      <Pressable
        onPress={togglePlay}
        accessibilityRole="button"
        accessibilityLabel={status.playing ? t("media.pause") : t("media.play")}
        style={({ pressed }) => [
          contentStyles.audioFullButton,
          { opacity: pressed ? 0.7 : 1 },
        ]}
      >
        <Ionicons
          name={status.playing ? "pause" : "play"}
          size={40}
          color="#fff"
          style={!status.playing && contentStyles.playIcon}
        />
      </Pressable>
      <Text style={contentStyles.audioFullTime}>
        {seconds(status.currentTime)} / {seconds(status.duration)}
      </Text>
    </View>
  );
}

// Texto nominado: entre comillas, en la cursiva de acento de la app
function NomineeTextCard({ text }: { text: string }) {
  const theme = useTheme();
  const neutralFill = theme.dark
    ? "rgba(255,255,255,0.08)"
    : "rgba(0,0,0,0.05)";

  return (
    <View style={[contentStyles.textCard, { backgroundColor: neutralFill }]}>
      <ScrollView
        nestedScrollEnabled
        showsVerticalScrollIndicator={false}
        style={contentStyles.textScroll}
      >
        <Text style={[contentStyles.quote, { color: theme.colors.onSurface }]}>
          «{text}»
        </Text>
      </ScrollView>
    </View>
  );
}

const contentStyles = StyleSheet.create({
  video: {
    width: "100%",
    height: 200,
    backgroundColor: "#000",
  },
  videoOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "rgba(0,0,0,0.25)",
    justifyContent: "center",
    alignItems: "center",
  },
  fullScreen: {
    width: "100%",
    height: "100%",
  },
  videoMissing: {
    height: 120,
    borderRadius: 14,
    justifyContent: "center",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 16,
  },
  videoMissingText: {
    fontFamily: "Archivo-Medium",
    fontSize: 14,
    textAlign: "center",
  },
  viewerError: {
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 32,
  },
  viewerErrorText: {
    fontFamily: "Archivo-Medium",
    fontSize: 16,
    color: "rgba(255,255,255,0.7)",
    textAlign: "center",
  },

  audio: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderRadius: 18,
    padding: 12,
  },
  audioPlay: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: "center",
    alignItems: "center",
  },
  // El triángulo de reproducir parece descentrado si no se empuja un poco
  playIcon: {
    marginLeft: 3,
  },
  audioText: {
    flex: 1,
    gap: 6,
  },
  audioTitle: {
    fontFamily: "Archivo-SemiBold",
    fontSize: 15,
  },
  wave: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    height: 16,
    opacity: 0.5,
  },
  waveBar: {
    width: 3,
    borderRadius: 2,
  },

  audioFull: {
    width: "100%",
    height: "100%",
    justifyContent: "center",
    alignItems: "center",
  },
  audioFullIcon: {
    marginBottom: 40,
  },
  audioFullButton: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: "rgba(255,255,255,0.15)",
    justifyContent: "center",
    alignItems: "center",
  },
  audioFullTime: {
    fontFamily: "Archivo-Medium",
    fontSize: 16,
    color: "rgba(255,255,255,0.7)",
    marginTop: 24,
    fontVariant: ["tabular-nums"],
  },

  textCard: {
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  textScroll: {
    maxHeight: 120,
  },
  quote: {
    fontFamily: "InstrumentSerif-Italic",
    fontSize: 22,
    lineHeight: 28,
  },

  viewerClose: {
    position: "absolute",
    left: 16,
    zIndex: 1,
  },
});

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    paddingHorizontal: 24,
  },
  // El título compartido trae su propio margen lateral
  titleWrapper: {
    marginHorizontal: -24,
    marginBottom: 12,
  },

  summary: {
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: "hidden",
    paddingHorizontal: 20,
    paddingVertical: 18,
  },
  summaryLabel: {
    fontFamily: "Archivo-SemiBold",
    fontSize: 14,
  },
  summaryValue: {
    fontFamily: "Archivo-Bold",
    fontSize: 30,
    lineHeight: 38,
    marginTop: 2,
    marginRight: 90,
  },
  summaryDetail: {
    fontFamily: "Archivo-Regular",
    fontSize: 14,
    lineHeight: 19,
    marginTop: 2,
    marginRight: 40,
  },

  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 64,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  // Hueco del tamaño de un avatar para que los textos queden alineados
  rowIconSlot: {
    width: 36,
    alignItems: "center",
  },
  rowText: {
    flex: 1,
  },
  rowTitle: {
    fontFamily: "Archivo-SemiBold",
    fontSize: 16,
  },
  rowSubtitle: {
    fontFamily: "Archivo-Regular",
    fontSize: 13,
    lineHeight: 17,
    marginTop: 2,
  },
  rowValue: {
    fontFamily: "Archivo-Medium",
    fontSize: 14,
    fontVariant: ["tabular-nums"],
  },
  voteButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    height: 34,
    paddingHorizontal: 14,
    borderRadius: 17,
  },
  voteText: {
    fontFamily: "Archivo-SemiBold",
    fontSize: 14,
  },

  // El contenido de cada nominado va bajo su fila, alineado con el texto
  nomineeContent: {
    paddingLeft: 16 + 36 + 12,
    paddingRight: 16,
    paddingBottom: 14,
  },
  mediaContainer: {
    borderRadius: 14,
    overflow: "hidden",
  },
  nomineeImage: {
    width: "100%",
    height: 200,
    borderRadius: 14,
  },

  skeletonTitle: {
    width: "70%",
    height: 36,
    borderRadius: 10,
    marginBottom: 10,
  },
  skeletonTitleShort: {
    width: "45%",
    marginBottom: 24,
  },
  skeletonCard: {
    height: 116,
    borderRadius: 24,
  },
  skeletonGroup: {
    height: 200,
    borderRadius: 22,
    marginTop: 24,
  },

  fullScreenImageContainer: {
    flex: 1,
    backgroundColor: "black",
    justifyContent: "center",
    alignItems: "center",
  },
  fullScreenImage: {
    width: "100%",
    height: "100%",
  },
});
