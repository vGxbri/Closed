/**
 * Perfil del grupo
 * Cómo te ven los demás en este grupo: alias, foto, tu actividad y tu pertenencia al grupo.
 */
import { Ionicons } from "@expo/vector-icons";
import { BlurTargetView } from "expo-blur";
import {
  GlassView,
  isGlassEffectAPIAvailable,
  isLiquidGlassAvailable,
} from "expo-glass-effect";
import * as ImagePicker from "expo-image-picker";
import { useRouter } from "expo-router";
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import SquircleView from "react-native-fast-squircle";
import { Text, useTheme } from "react-native-paper";
import Animated, { FadeIn, FadeInDown } from "react-native-reanimated";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { BottomSheetModal } from "@/components/ui/BottomSheetModal";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { FloatingTopBar, TOP_BAR_HEIGHT } from "@/components/ui/FloatingTopBar";
import { MenuOption, OptionsMenu } from "@/components/ui/OptionsMenu";
import { SaveButton } from "@/components/ui/SaveButton";
import { useSnackbar } from "@/components/ui/SnackbarContext";
import { getAvatarSeed, UserAvatar } from "@/components/ui/UserAvatar";
import { useAuth, useGroup } from "@/hooks";
import { useGroupRouteId } from "@/hooks/useGroupRouteId";
import {
  getMemberAvatarUrl,
  getMemberDisplayName,
  roleLabel,
} from "@/lib/memberProfile";
import { groupsService, widgetsService } from "@/services";
import { GroupMemberView } from "@/types/database";
import { formatDate } from "@/lib/format";
import { t } from "@/lib/i18n";

// Liquid Glass solo existe en iOS 26+; en el resto los controles son superficies opacas.
const glassAvailable = isLiquidGlassAvailable() && isGlassEffectAPIAvailable();

function formatTimeSince(dateString: string): string {
  const diffMs = Date.now() - new Date(dateString).getTime();

  const totalDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
  if (totalDays < 1) return t("dates.today");
  if (totalDays < 30) return t("dates.dayCount", { count: totalDays });

  const months = Math.floor(totalDays / 30);
  if (months < 12) return t("dates.monthCount", { count: months });

  return t("dates.yearCount", { count: Math.floor(months / 12) });
}

function formatJoinedDate(dateString: string): string {
  return formatDate(dateString, {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

interface SectionProps {
  title: string;
  /** Texto de ayuda bajo el bloque, como los pies de sección de iOS. */
  footer?: string;
  delay: number;
  children: React.ReactNode;
}

// Sección: título, bloque agrupado con las filas y pie opcional
function Section({ title, footer, delay, children }: SectionProps) {
  const theme = useTheme();

  return (
    <Animated.View
      entering={FadeInDown.duration(400).delay(delay)}
      style={styles.section}
    >
      <Text
        accessibilityRole="header"
        style={[styles.sectionTitle, { color: theme.colors.onSurfaceVariant }]}
      >
        {title}
      </Text>
      <SquircleView
        style={[
          styles.group,
          {
            backgroundColor: theme.colors.surface,
            borderColor: theme.colors.outlineVariant,
          },
        ]}
        cornerSmoothing={1}
      >
        {children}
      </SquircleView>
      {footer && (
        <Text
          style={[
            styles.sectionFooter,
            { color: theme.colors.onSurfaceVariant },
          ]}
        >
          {footer}
        </Text>
      )}
    </Animated.View>
  );
}

function Separator({ inset = 52 }: { inset?: number }) {
  const theme = useTheme();

  return (
    <View
      style={[
        styles.separator,
        { backgroundColor: theme.colors.outlineVariant, marginLeft: inset },
      ]}
    />
  );
}

interface ActionRowProps {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  value?: string;
  destructive?: boolean;
  disabled?: boolean;
  onPress: () => void;
}

function ActionRow({
  icon,
  title,
  value,
  destructive = false,
  disabled = false,
  onPress,
}: ActionRowProps) {
  const theme = useTheme();
  const color = destructive ? theme.colors.error : theme.colors.onSurface;

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={value ? `${title}: ${value}` : title}
      style={({ pressed }) => [styles.row, { opacity: pressed ? 0.55 : 1 }]}
    >
      <Ionicons
        name={icon}
        size={22}
        color={destructive ? theme.colors.error : theme.colors.primary}
      />
      <Text style={[styles.rowTitle, styles.rowFill, { color }]}>{title}</Text>
      {value && (
        <Text
          style={[styles.rowValue, { color: theme.colors.onSurfaceVariant }]}
          numberOfLines={1}
        >
          {value}
        </Text>
      )}
      {!destructive && (
        <Ionicons
          name="chevron-forward"
          size={17}
          color={theme.colors.onSurfaceVariant}
        />
      )}
    </Pressable>
  );
}

const ProfileSkeleton = React.memo(() => {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const block = theme.colors.surfaceVariant;

  return (
    <Animated.View
      entering={FadeIn.duration(400)}
      style={[
        styles.content,
        { paddingTop: insets.top + TOP_BAR_HEIGHT, alignItems: "center" },
      ]}
    >
      <View style={[styles.skeletonAvatar, { backgroundColor: block }]} />
      <View style={[styles.skeletonName, { backgroundColor: block }]} />
      <View style={[styles.skeletonRole, { backgroundColor: block }]} />
      <View style={[styles.skeletonGroup, { backgroundColor: block }]} />
      <View style={[styles.skeletonGroup, { backgroundColor: block }]} />
    </Animated.View>
  );
});

ProfileSkeleton.displayName = "ProfileSkeleton";

export default function ProfileScreen() {
  const id = useGroupRouteId();
  const { user, profile } = useAuth();
  const {
    group,
    isLoading,
    leaveGroup,
    isOwner,
    updateMyMembership,
    uploadMemberAvatar,
    transferOwnership,
  } = useGroup(id as string);
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const backgroundRef = useRef(null);
  const router = useRouter();
  const { showSnackbar } = useSnackbar();

  // null mientras no se toca el campo: así siempre refleja el alias guardado
  const [aliasDraft, setAliasDraft] = useState<string | null>(null);
  const [isSavingAlias, setIsSavingAlias] = useState(false);

  const [showPhotoMenu, setShowPhotoMenu] = useState(false);
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);

  const [showTransferSheet, setShowTransferSheet] = useState(false);
  const [transferTarget, setTransferTarget] = useState<GroupMemberView | null>(
    null,
  );
  const [isTransferring, setIsTransferring] = useState(false);

  const [showLeaveDialog, setShowLeaveDialog] = useState(false);
  const [isLeaving, setIsLeaving] = useState(false);

  const [activity, setActivity] = useState<{
    messages: number;
    photos: number;
  } | null>(null);
  const [hasGallery, setHasGallery] = useState(false);

  const myMembership = useMemo(
    () => group?.members.find((m) => m.user_id === user?.id) ?? null,
    [group, user],
  );

  // Actividad del miembro; las fotos solo cuentan si el grupo tiene el Archivo activo
  useEffect(() => {
    if (!id || !user) return;
    let cancelled = false;

    groupsService
      .getMemberActivity(id as string, user.id)
      .then((result) => {
        if (!cancelled) setActivity(result);
      })
      .catch(() => {});
    widgetsService
      .getGroupWidgets(id as string)
      .then((widgets) => {
        if (!cancelled) {
          setHasGallery(widgets.some((w) => w.widget.name === "Archivo"));
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [id, user]);

  const savedAlias = myMembership?.group_display_name?.trim() ?? "";
  const aliasValue = aliasDraft ?? savedAlias;
  const aliasDirty = aliasDraft !== null && aliasDraft.trim() !== savedAlias;

  const handleSaveAlias = useCallback(async () => {
    if (!aliasDirty || aliasDraft === null) return;
    const next = aliasDraft.trim();
    try {
      setIsSavingAlias(true);
      // Sin alias se vuelve a usar el nombre del perfil
      await updateMyMembership({ group_display_name: next || null });
      setAliasDraft(null);
      showSnackbar(
        next ? t("profile.aliasSaved") : t("profile.aliasRemoved"),
        "success",
      );
    } catch {
      showSnackbar(t("profile.aliasSaveFailed"), "error");
    } finally {
      setIsSavingAlias(false);
    }
  }, [aliasDirty, aliasDraft, updateMyMembership, showSnackbar]);

  const setGroupAvatar = useCallback(
    async (value: string | null, success: string) => {
      try {
        setIsUploadingPhoto(true);
        await updateMyMembership({ group_avatar_url: value });
        showSnackbar(success, "success");
      } catch {
        showSnackbar(t("profile.photoChangeFailed"), "error");
      } finally {
        setIsUploadingPhoto(false);
      }
    },
    [updateMyMembership, showSnackbar],
  );

  const pickPhoto = useCallback(async () => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: "images",
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.8,
    });
    if (result.canceled || !result.assets[0]) return;

    try {
      setIsUploadingPhoto(true);
      const publicUrl = await uploadMemberAvatar(result.assets[0].uri);
      await updateMyMembership({ group_avatar_url: publicUrl });
      showSnackbar(t("profile.photoUpdated"), "success");
    } catch {
      showSnackbar(t("profile.photoUploadFailed"), "error");
    } finally {
      setIsUploadingPhoto(false);
    }
  }, [uploadMemberAvatar, updateMyMembership, showSnackbar]);

  const handleLeave = useCallback(async () => {
    try {
      setIsLeaving(true);
      await leaveGroup();
      setShowLeaveDialog(false);
      router.replace("/(tabs)/groups");
    } catch {
      setShowLeaveDialog(false);
      showSnackbar(t("profile.leaveFailed"), "error");
    } finally {
      setIsLeaving(false);
    }
  }, [leaveGroup, router, showSnackbar]);

  const handleTransfer = useCallback(async () => {
    if (!transferTarget) return;
    try {
      setIsTransferring(true);
      await transferOwnership(transferTarget.user_id);
      showSnackbar(
        t("profile.newOwner", { name: getMemberDisplayName(transferTarget) }),
        "success",
      );
    } catch {
      showSnackbar(t("profile.transferFailed"), "error");
    } finally {
      setIsTransferring(false);
      setTransferTarget(null);
    }
  }, [transferTarget, transferOwnership, showSnackbar]);

  // Administradores primero: son los candidatos más naturales
  const transferableMembers = useMemo(
    () =>
      (group?.members ?? [])
        .filter((m) => m.user_id !== user?.id)
        .sort(
          (a, b) => (a.role === "admin" ? 0 : 1) - (b.role === "admin" ? 0 : 1),
        ),
    [group, user?.id],
  );

  if (isLoading || !group) {
    return (
      <View
        style={[styles.container, { backgroundColor: theme.colors.background }]}
      >
        <ProfileSkeleton />
        <FloatingTopBar onBack={() => router.back()} />
      </View>
    );
  }

  const displayName = myMembership
    ? getMemberDisplayName(myMembership)
    : profile?.display_name || t("common.user");
  const avatarUrl = myMembership
    ? getMemberAvatarUrl(myMembership)
    : (profile?.avatar_url ?? null);
  const roleName = roleLabel(myMembership?.role);

  // group_avatar_url: null usa la foto del perfil, "" no muestra ninguna y una URL es la propia del grupo
  const groupAvatar = myMembership?.group_avatar_url;
  const hasCustomPhoto = !!groupAvatar;
  const usesProfilePhoto = groupAvatar == null && !!profile?.avatar_url;
  const photoStatus = hasCustomPhoto
    ? t("profile.photoGroupOnly")
    : usesProfilePhoto
      ? t("profile.photoFromProfile")
      : t("profile.noPhoto");

  const photoOptions: MenuOption[] = [
    {
      label: hasCustomPhoto
        ? t("profile.chooseAnotherPhoto")
        : t("profile.chooseFromLibrary"),
      icon: "images-outline",
      action: pickPhoto,
    },
    ...(profile?.avatar_url && groupAvatar != null
      ? [
          {
            label: t("profile.useProfilePhoto"),
            icon: "person-circle-outline" as const,
            action: () => setGroupAvatar(null, t("profile.usingProfilePhoto")),
          },
        ]
      : []),
    ...(avatarUrl
      ? [
          {
            label: t("profile.removePhoto"),
            icon: "trash-outline" as const,
            isDestructive: true,
            action: () => setGroupAvatar("", t("profile.photoRemoved")),
          },
        ]
      : []),
  ];

  const joinedAt = myMembership?.joined_at;
  // Resumen de tu paso por el grupo en una línea: cifra destacada y texto en gris
  const timeInGroup = joinedAt ? formatTimeSince(joinedAt) : null;
  const summary: { value: string; text: string }[] = [
    ...(timeInGroup
      ? [
          timeInGroup === t("dates.today")
            ? { value: t("profile.sinceToday"), text: "" }
            : { value: timeInGroup, text: ` ${t("profile.inTheGroup")}` },
        ]
      : []),
    ...(activity
      ? [
          {
            value: String(activity.messages),
            text: ` ${t("profile.messagesWord", { count: activity.messages })}`,
          },
          ...(hasGallery
            ? [
                {
                  value: String(activity.photos),
                  text: ` ${t("profile.photosWord", { count: activity.photos })}`,
                },
              ]
            : []),
        ]
      : []),
  ];
  const summaryLabel = [
    joinedAt
      ? t("profile.memberSince", { date: formatJoinedDate(joinedAt) })
      : null,
    ...summary.slice(timeInGroup ? 1 : 0).map((item) => item.value + item.text),
  ]
    .filter(Boolean)
    .join(", ");

  const neutralFill = theme.dark
    ? "rgba(255,255,255,0.08)"
    : "rgba(0,0,0,0.05)";

  const badgeIcon = isUploadingPhoto ? (
    <ActivityIndicator size="small" color={theme.colors.onSurface} />
  ) : (
    <Ionicons name="camera" size={19} color={theme.colors.onSurface} />
  );

  return (
    <>
      <BlurTargetView
        ref={backgroundRef}
        style={[styles.container, { backgroundColor: theme.colors.background }]}
      >
        <KeyboardAwareScrollView
          contentContainerStyle={[
            styles.content,
            {
              paddingTop: insets.top + TOP_BAR_HEIGHT,
              // En iOS la barra nativa ya forma parte del área segura inferior.
              paddingBottom: insets.bottom + (Platform.OS === "ios" ? 24 : 96),
            },
          ]}
          keyboardShouldPersistTaps="handled"
          bottomOffset={24}
          showsVerticalScrollIndicator={false}
        >
          {/* Cómo te ven los demás en este grupo */}
          <Animated.View entering={FadeIn.duration(400)} style={styles.hero}>
            <Pressable
              onPress={() => setShowPhotoMenu(true)}
              disabled={isUploadingPhoto}
              accessibilityRole="button"
              accessibilityLabel={t("profile.changePhotoInGroup")}
              style={({ pressed }) => ({
                transform: [{ scale: pressed ? 0.97 : 1 }],
              })}
            >
              <UserAvatar
                uri={avatarUrl}
                name={displayName}
                seed={user ? getAvatarSeed(user.id, id) : undefined}
                size={116}
                borderRadius={38}
              />
              {glassAvailable ? (
                <GlassView style={styles.avatarBadge}>{badgeIcon}</GlassView>
              ) : (
                <View
                  style={[
                    styles.avatarBadge,
                    styles.avatarBadgeSolid,
                    {
                      backgroundColor: theme.colors.surface,
                      borderColor: theme.colors.outlineVariant,
                    },
                  ]}
                >
                  {badgeIcon}
                </View>
              )}
            </Pressable>

            <Text
              accessibilityRole="header"
              style={[styles.name, { color: theme.colors.onSurface }]}
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {displayName}
            </Text>
            <Text
              style={[styles.role, { color: theme.colors.onSurfaceVariant }]}
              numberOfLines={1}
            >
              {t("profile.roleOf", { role: roleName })}{" "}
              <Text style={[styles.roleGroup, { color: theme.colors.primary }]}>
                {group.name}
              </Text>
            </Text>

            {summary.length > 0 && (
              <Animated.Text
                entering={FadeIn.duration(300)}
                accessibilityLabel={summaryLabel}
                style={[
                  styles.summary,
                  { color: theme.colors.onSurfaceVariant },
                ]}
              >
                {summary.map((item, index) => (
                  <React.Fragment key={index}>
                    {index > 0 && "  ·  "}
                    <Text
                      style={[
                        styles.summaryValue,
                        { color: theme.colors.onSurface },
                      ]}
                    >
                      {item.value}
                    </Text>
                    {item.text}
                  </React.Fragment>
                ))}
              </Animated.Text>
            )}
          </Animated.View>

          <Section
            title={t("profile.identityHere")}
            footer={t("profile.identityFooter", { group: group.name })}
            delay={140}
          >
            <View style={styles.row}>
              <Ionicons
                name="at-outline"
                size={22}
                color={theme.colors.primary}
              />
              <TextInput
                accessibilityLabel={t("profile.aliasInGroup")}
                accessibilityHint={t("profile.aliasHint")}
                // Sin alias se muestra el nombre del perfil, que es el que verán los demás
                placeholder={profile?.display_name || t("profile.alias")}
                placeholderTextColor={theme.colors.onSurfaceVariant}
                value={aliasValue}
                onChangeText={setAliasDraft}
                maxLength={30}
                style={[
                  styles.rowTitle,
                  styles.rowFill,
                  styles.aliasInput,
                  { color: theme.colors.onSurface },
                ]}
                selectionColor={theme.colors.primary}
                returnKeyType="done"
                onSubmitEditing={handleSaveAlias}
              />
              {aliasValue.length > 0 && (
                <Pressable
                  onPress={() => setAliasDraft("")}
                  accessibilityRole="button"
                  accessibilityLabel={t("profile.clearAlias")}
                  hitSlop={10}
                  style={({ pressed }) => [
                    styles.clearButton,
                    {
                      backgroundColor: neutralFill,
                      opacity: pressed ? 0.5 : 1,
                    },
                  ]}
                >
                  <Ionicons
                    name="close"
                    size={14}
                    color={theme.colors.onSurfaceVariant}
                  />
                </Pressable>
              )}
            </View>
            <Separator />
            <ActionRow
              icon="camera-outline"
              title={t("media.photo")}
              value={photoStatus}
              onPress={() => setShowPhotoMenu(true)}
              disabled={isUploadingPhoto}
            />
          </Section>

          <Section
            title={t("profile.yourPlace")}
            footer={isOwner ? t("profile.ownerLeaveFooter") : undefined}
            delay={200}
          >
            {isOwner ? (
              <ActionRow
                icon="swap-horizontal-outline"
                title={t("profile.transferOwnership")}
                onPress={() =>
                  transferableMembers.length === 0
                    ? showSnackbar(t("profile.noOneToTransfer"), "info")
                    : setShowTransferSheet(true)
                }
              />
            ) : (
              <ActionRow
                icon="log-out-outline"
                title={t("profile.leaveGroup")}
                destructive
                onPress={() => setShowLeaveDialog(true)}
              />
            )}
          </Section>
        </KeyboardAwareScrollView>

        <FloatingTopBar
          onBack={() => router.back()}
          right={
            aliasDirty && (
              <SaveButton onPress={handleSaveAlias} saving={isSavingAlias} />
            )
          }
        />

        <BottomSheetModal
          visible={showTransferSheet}
          onDismiss={() => setShowTransferSheet(false)}
          blurTarget={backgroundRef}
          contentStyle={styles.sheetContent}
        >
          <Text
            accessibilityRole="header"
            style={[styles.sheetTitle, { color: theme.colors.onSurface }]}
          >
            {t("profile.transferOwnership")}
          </Text>
          <Text
            style={[
              styles.sheetSubtitle,
              { color: theme.colors.onSurfaceVariant },
            ]}
          >
            {t("profile.chooseNewOwner")}
          </Text>

          <ScrollView
            style={styles.sheetList}
            showsVerticalScrollIndicator={false}
          >
            <View style={[styles.sheetGroup, { backgroundColor: neutralFill }]}>
              {transferableMembers.map((member, index) => {
                const memberName = getMemberDisplayName(member);
                return (
                  <React.Fragment key={member.user_id}>
                    {index > 0 && <Separator inset={66} />}
                    <Pressable
                      onPress={() => {
                        setShowTransferSheet(false);
                        // La confirmación se abre cuando la hoja ya se ha cerrado
                        setTimeout(() => setTransferTarget(member), 300);
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={`${memberName}, ${roleLabel(member.role)}`}
                      style={({ pressed }) => [
                        styles.row,
                        { opacity: pressed ? 0.55 : 1 },
                      ]}
                    >
                      <UserAvatar
                        uri={getMemberAvatarUrl(member)}
                        name={memberName}
                        seed={getAvatarSeed(member.user_id, member.group_id)}
                        size={36}
                      />
                      <Text
                        style={[
                          styles.rowTitle,
                          styles.rowFill,
                          { color: theme.colors.onSurface },
                        ]}
                        numberOfLines={1}
                      >
                        {memberName}
                      </Text>
                      <Text
                        style={[
                          styles.rowValue,
                          { color: theme.colors.onSurfaceVariant },
                        ]}
                      >
                        {roleLabel(member.role)}
                      </Text>
                    </Pressable>
                  </React.Fragment>
                );
              })}
            </View>
          </ScrollView>
        </BottomSheetModal>
      </BlurTargetView>

      <OptionsMenu
        visible={showPhotoMenu}
        title={t("profile.yourPhotoInGroup")}
        options={photoOptions}
        onDismiss={() => setShowPhotoMenu(false)}
        blurTarget={backgroundRef}
      />

      <ConfirmDialog
        visible={!!transferTarget}
        title={t("profile.transferOwnership")}
        message={
          transferTarget
            ? t("profile.transferConfirm", {
                name: getMemberDisplayName(transferTarget),
                group: group.name,
              })
            : ""
        }
        type="warning"
        confirmText={
          isTransferring ? "Transfiriendo..." : t("profile.transfer")
        }
        cancelText={t("common.cancel")}
        onConfirm={handleTransfer}
        onCancel={() => setTransferTarget(null)}
        showCancel
        blurTargetRef={backgroundRef}
      />

      <ConfirmDialog
        visible={showLeaveDialog}
        title={t("profile.leaveConfirm.title")}
        message={t("profile.leaveConfirm.message", { group: group.name })}
        type="error"
        confirmText={
          isLeaving ? t("profile.leaving") : t("profile.leaveConfirm.confirm")
        }
        cancelText={t("common.cancel")}
        onConfirm={handleLeave}
        onCancel={() => setShowLeaveDialog(false)}
        showCancel
        blurTargetRef={backgroundRef}
      />
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { paddingHorizontal: 20 },

  hero: {
    alignItems: "center",
    paddingTop: 4,
  },
  avatarBadge: {
    position: "absolute",
    right: -6,
    bottom: -6,
    width: 40,
    height: 40,
    borderRadius: 20,
    justifyContent: "center",
    alignItems: "center",
  },
  avatarBadgeSolid: {
    borderWidth: StyleSheet.hairlineWidth,
  },
  name: {
    fontFamily: "Archivo-Bold",
    fontSize: 28,
    marginTop: 18,
    maxWidth: "100%",
  },
  role: {
    fontFamily: "Archivo-Regular",
    fontSize: 15,
    marginTop: 4,
    maxWidth: "100%",
  },
  roleGroup: {
    fontFamily: "InstrumentSerif-Italic",
    fontSize: 19,
  },

  summary: {
    fontFamily: "Archivo-Regular",
    fontSize: 14,
    lineHeight: 20,
    textAlign: "center",
    marginTop: 12,
  },
  summaryValue: {
    fontFamily: "Archivo-SemiBold",
  },

  section: { marginTop: 28 },
  sectionTitle: {
    fontFamily: "Archivo-SemiBold",
    fontSize: 14,
    letterSpacing: 0.2,
    marginBottom: 8,
    marginLeft: 6,
  },
  sectionFooter: {
    fontFamily: "Archivo-Regular",
    fontSize: 13,
    lineHeight: 18,
    marginTop: 8,
    marginHorizontal: 6,
  },
  group: {
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: "hidden",
  },
  separator: { height: StyleSheet.hairlineWidth },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    minHeight: 56,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  rowFill: { flex: 1 },
  rowTitle: {
    fontFamily: "Archivo-SemiBold",
    fontSize: 16,
  },
  rowValue: {
    fontFamily: "Archivo-Regular",
    fontSize: 15,
    maxWidth: "45%",
  },
  aliasInput: {
    paddingVertical: 8,
  },
  clearButton: {
    width: 22,
    height: 22,
    borderRadius: 11,
    justifyContent: "center",
    alignItems: "center",
  },

  sheetContent: {
    paddingHorizontal: 16,
    paddingBottom: 34,
  },
  sheetTitle: {
    fontFamily: "Archivo-Bold",
    fontSize: 20,
    lineHeight: 25,
    paddingHorizontal: 6,
    paddingTop: 4,
  },
  sheetSubtitle: {
    fontFamily: "Archivo-Regular",
    fontSize: 14,
    lineHeight: 19,
    paddingHorizontal: 6,
    marginTop: 4,
    marginBottom: 14,
  },
  sheetList: { maxHeight: 420 },
  sheetGroup: {
    borderRadius: 22,
    overflow: "hidden",
  },

  skeletonAvatar: { width: 116, height: 116, borderRadius: 38 },
  skeletonName: { width: 180, height: 30, borderRadius: 10, marginTop: 18 },
  skeletonRole: { width: 140, height: 16, borderRadius: 8, marginTop: 8 },
  skeletonGroup: {
    alignSelf: "stretch",
    height: 112,
    borderRadius: 22,
    marginTop: 28,
  },
});
