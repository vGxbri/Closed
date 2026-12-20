/**
 * Unión por enlace de invitación
 * Muestra el grupo al que invita un código o enlace y permite unirse a él.
 */
import { Ionicons } from "@expo/vector-icons";
import { BlurTargetView } from "expo-blur";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import SquircleView from "react-native-fast-squircle";
import { Text, useTheme } from "react-native-paper";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";

import { CircleButton } from "@/components/ui/CircleButton";
import { ConfirmDialog, DialogType } from "@/components/ui/ConfirmDialog";
import { CTAButton } from "@/components/ui/CTAButton";
import { GroupCover } from "@/components/ui/GroupCover";
import { StatusView, TextLink } from "@/components/ui/StatusView";
import { StepTitle } from "@/components/ui/StepTitle";
import { useAuth } from "@/hooks";
import { normalizeInviteCode } from "@/lib/inviteLink";
import { groupsService } from "@/services";
import { GroupInvite } from "@/types/database";
import { getErrorMessage } from "@/lib/errors";
import { t } from "@/lib/i18n";

type JoinState =
  "loading" | "preview" | "joining" | "success" | "error" | "already_member";

export default function JoinGroupScreen() {
  const params = useLocalSearchParams<{ code: string | string[] }>();
  const inviteCode = normalizeInviteCode(params.code);
  const router = useRouter();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { isAuthenticated, isLoading: authLoading } = useAuth();
  const backgroundRef = useRef(null);

  const [state, setState] = useState<JoinState>("loading");
  const [group, setGroup] = useState<GroupInvite | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [dialogConfig, setDialogConfig] = useState<{
    visible: boolean;
    title: string;
    message: string;
    type: DialogType;
    confirmText?: string;
    cancelText?: string;
    showCancel?: boolean;
    onConfirm: () => void;
  }>({
    visible: false,
    title: "",
    message: "",
    type: "info",
    onConfirm: () => {},
  });

  const hideDialog = () =>
    setDialogConfig((prev) => ({ ...prev, visible: false }));

  const loadGroupPreview = useCallback(async () => {
    try {
      setState("loading");
      const groupData = await groupsService.getGroupByInviteCode(inviteCode!);

      if (!groupData) {
        if (!isAuthenticated) {
          setGroup(null);
          setState("preview");
          return;
        }
        setError(t("join.invalidOrExpired"));
        setState("error");
        return;
      }

      setGroup(groupData);
      setState("preview");
    } catch {
      if (!isAuthenticated) {
        setGroup(null);
        setState("preview");
        return;
      }
      setError(t("join.loadFailed"));
      setState("error");
    }
  }, [inviteCode, isAuthenticated]);

  useEffect(() => {
    if (authLoading) return;

    if (!inviteCode) {
      setError(t("join.invalid"));
      setState("error");
      return;
    }

    loadGroupPreview();
  }, [inviteCode, authLoading, loadGroupPreview]);

  const handleJoin = async () => {
    if (!isAuthenticated) {
      setDialogConfig({
        visible: true,
        title: t("join.signIn.title"),
        message: t("join.signIn.message"),
        type: "info",
        confirmText: t("join.signIn.confirm"),
        cancelText: t("common.cancel"),
        onConfirm: () =>
          router.push({
            pathname: "/auth/login",
            params: { returnTo: `/join/${inviteCode}` },
          }),
        showCancel: true,
      });
      return;
    }

    try {
      setState("joining");
      const joinedGroupId = await groupsService.joinGroup(inviteCode!);
      setState("success");

      setTimeout(() => {
        router.replace({
          pathname: "/(tabs)/groups/group/[id]",
          params: { id: joinedGroupId },
        });
      }, 1500);
    } catch (err) {
      const message = err instanceof Error ? err.message : t("join.joinFailed");

      if (message.includes("already a member")) {
        setState("already_member");
      } else {
        // El servicio devuelve este error en inglés
        setError(
          message.includes("Invalid invite code")
            ? t("join.invalidOrExpired")
            : getErrorMessage(err, t("join.joinFailed")),
        );
        setState("error");
      }
    }
  };

  const handleGoToGroup = () => {
    if (group) {
      router.replace({
        pathname: "/(tabs)/groups/group/[id]",
        params: { id: group.id },
      });
    }
  };

  const handleGoHome = () => {
    router.replace("/");
  };

  // Vuelve a la pantalla del código si se llegó desde ella; si no, la abre
  const handleTryAnotherCode = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/join/joinGroup");
    }
  };

  if (state === "loading" || authLoading) {
    return (
      <StatusView
        color={theme.colors.primary}
        title={t("join.loading")}
        message={t("join.oneMoment")}
      />
    );
  }

  if (state === "joining") {
    return (
      <StatusView
        color={theme.colors.primary}
        title={t("join.joining")}
        message={t("join.oneMoment")}
      />
    );
  }

  if (state === "success") {
    return (
      <StatusView
        icon="checkmark-circle"
        color="#2E7D32"
        title={t("join.success.title")}
        message={t("join.success.message", { name: group?.name ?? "" })}
      />
    );
  }

  if (state === "error") {
    return (
      <StatusView
        icon="alert-circle"
        color={theme.colors.error}
        title={t("join.invalidTitle")}
        message={error ?? ""}
        onClose={handleGoHome}
      >
        <CTAButton
          title={t("join.tryAnother")}
          iconName="refresh"
          onPress={handleTryAnotherCode}
        />
        <TextLink label={t("join.goHome")} onPress={handleGoHome} />
      </StatusView>
    );
  }

  if (state === "already_member") {
    return (
      <StatusView
        icon="checkmark-circle"
        color={theme.colors.primary}
        title={t("join.already.title")}
        message={t("join.already.message", { name: group?.name ?? "" })}
        onClose={handleGoHome}
      >
        <CTAButton title={t("join.goToGroup")} onPress={handleGoToGroup} />
      </StatusView>
    );
  }

  return (
    <BlurTargetView ref={backgroundRef} style={styles.container}>
      <SafeAreaView
        style={[styles.container, { backgroundColor: theme.colors.background }]}
        edges={["top", "left", "right"]}
      >
        <View style={styles.topBar}>
          <CircleButton
            icon="close"
            label={t("common.close")}
            onPress={handleGoHome}
          />
        </View>

        <StepTitle
          main={t("join.titleMain")}
          accent={t("join.titleAccent")}
          subtitle={
            isAuthenticated ? t("join.subtitle") : t("join.subtitleSignedOut")
          }
        />

        <View style={styles.previewContent}>
          <SquircleView
            style={[
              styles.groupCard,
              {
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.outlineVariant,
              },
            ]}
            cornerSmoothing={1}
          >
            {group ? (
              <GroupCover
                uri={group.cover_image_url}
                name={group.name}
                style={styles.groupCover}
              />
            ) : (
              // Sin sesión no se pueden leer los datos del grupo
              <View
                style={[
                  styles.groupCover,
                  styles.groupCoverPlaceholder,
                  { backgroundColor: theme.colors.surfaceVariant },
                ]}
              >
                <Ionicons
                  name="lock-closed"
                  size={36}
                  color={theme.colors.onSurfaceVariant}
                />
              </View>
            )}

            <View style={styles.groupInfo}>
              <Text
                style={[styles.groupName, { color: theme.colors.onSurface }]}
                numberOfLines={2}
              >
                {group?.name ?? t("join.privateGroup")}
              </Text>
              {!!group?.description && (
                <Text
                  style={[
                    styles.groupDescription,
                    { color: theme.colors.onSurfaceVariant },
                  ]}
                  numberOfLines={3}
                >
                  {group.description}
                </Text>
              )}
              <View style={styles.codeLine}>
                <Ionicons
                  name="key-outline"
                  size={14}
                  color={theme.colors.onSurfaceVariant}
                />
                <Text
                  style={[
                    styles.codeText,
                    { color: theme.colors.onSurfaceVariant },
                  ]}
                  accessibilityLabel={t("join.codeLabel", {
                    code: inviteCode?.split("").join(" ") ?? "",
                  })}
                >
                  {inviteCode}
                </Text>
              </View>
            </View>
          </SquircleView>
        </View>

        <View style={[styles.footer, { paddingBottom: 12 + insets.bottom }]}>
          <CTAButton
            title={isAuthenticated ? t("join.join") : t("join.signInToJoin")}
            onPress={handleJoin}
          />
          <TextLink label={t("common.cancel")} onPress={handleGoHome} />
        </View>
      </SafeAreaView>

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
    </BlurTargetView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  topBar: {
    flexDirection: "row",
    paddingHorizontal: 16,
    marginTop: 12,
    marginBottom: 8,
  },

  previewContent: {
    flex: 1,
    paddingHorizontal: 24,
    paddingTop: 14,
  },
  groupCard: {
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: "hidden",
  },
  groupCover: {
    height: 170,
  },
  groupCoverPlaceholder: {
    alignItems: "center",
    justifyContent: "center",
  },
  groupInfo: {
    paddingHorizontal: 18,
    paddingVertical: 16,
    gap: 6,
  },
  groupName: {
    fontFamily: "Archivo-Bold",
    fontSize: 20,
    lineHeight: 25,
  },
  groupDescription: {
    fontFamily: "Archivo-Regular",
    fontSize: 14,
    lineHeight: 20,
  },
  codeLine: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 4,
  },
  codeText: {
    fontFamily: "Archivo-SemiBold",
    fontSize: 13,
    letterSpacing: 1.5,
  },

  footer: {
    paddingHorizontal: 24,
    paddingTop: 12,
    gap: 14,
    alignItems: "center",
  },
});
