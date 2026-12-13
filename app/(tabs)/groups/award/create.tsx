/**
 * Crear premio
 * Formulario en bloques agrupados para registrar un nuevo premio en el grupo.
 */
import { BlurTargetView } from "expo-blur";
import * as Haptics from "expo-haptics";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useMemo, useState } from "react";
import { Keyboard, ScrollView, StyleSheet, View } from "react-native";
import { useTheme } from "react-native-paper";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  AwardFormSkeleton,
  AwardIconPicker,
  AwardIdentityFields,
  NomineePicker,
  VoteTypePicker,
  VotingOptions,
} from "@/components/award/AwardForm";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { CTAButton } from "@/components/ui/CTAButton";
import { FloatingTopBar, TOP_BAR_HEIGHT } from "@/components/ui/FloatingTopBar";
import { KeyboardFooter } from "@/components/ui/KeyboardFooter";
import { useSnackbar } from "@/components/ui/SnackbarContext";
import { StatusView } from "@/components/ui/StatusView";
import { StepTitle } from "@/components/ui/StepTitle";
import { defaultAwardIcon, IconName } from "@/constants/icons";
import { useAuth, useGroup } from "@/hooks";
import { awardsService } from "@/services";
import { VoteType } from "@/types/database";
import { getErrorMessage } from "@/lib/errors";
import { t } from "@/lib/i18n";

export default function CreateAwardScreen() {
  const { groupId } = useLocalSearchParams<{ groupId: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const theme = useTheme();
  const { showSnackbar } = useSnackbar();
  const { user } = useAuth();
  const backgroundRef = React.useRef(null);

  const { group, isLoading: groupLoading, isAdmin } = useGroup(groupId);

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [selectedIcon, setSelectedIcon] = useState<IconName>(defaultAwardIcon);
  const [selectedNominees, setSelectedNominees] = useState<string[]>([]);
  const [selectedVoteType, setSelectedVoteType] = useState<VoteType>("person");
  const [nomineesCanVote, setNomineesCanVote] = useState(false);
  const [allowSelfVote, setAllowSelfVote] = useState(false);
  const [allowVoteChange, setAllowVoteChange] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const canCreateAward = isAdmin || group?.settings?.allow_member_nominations;
  const activeMembers = useMemo(
    () => (group?.members || []).filter((m) => m.is_active),
    [group?.members],
  );

  const toggleNominee = useCallback((userId: string) => {
    setSelectedNominees((prev) =>
      prev.includes(userId)
        ? prev.filter((id) => id !== userId)
        : [...prev, userId],
    );
  }, []);

  const needsNominees = selectedVoteType === "person";
  const canSubmit =
    !!name.trim() && (!needsNominees || selectedNominees.length >= 2);

  const handleCreate = useCallback(async () => {
    if (!canSubmit || !groupId) return;

    try {
      setLoading(true);
      Keyboard.dismiss();

      await awardsService.createAward({
        group_id: groupId,
        name: name.trim(),
        description: description.trim() || undefined,
        icon: selectedIcon,
        vote_type: selectedVoteType,
        nominee_ids: needsNominees ? selectedNominees : [],
        voting_settings: {
          allow_vote_change: allowVoteChange,
          ...(needsNominees && {
            nominees_can_vote: nomineesCanVote,
            allow_self_vote: nomineesCanVote && allowSelfVote,
          }),
        },
      });

      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      showSnackbar(t("award.created"), "success");
      router.back();
    } catch (err) {
      setErrorMessage(getErrorMessage(err, t("errors.checkConnection")));
    } finally {
      setLoading(false);
    }
  }, [
    canSubmit,
    name,
    description,
    selectedIcon,
    selectedVoteType,
    needsNominees,
    selectedNominees,
    nomineesCanVote,
    allowSelfVote,
    allowVoteChange,
    groupId,
    router,
    showSnackbar,
  ]);

  // Deja sitio a la barra flotante, que va por encima del contenido
  const contentTop = insets.top + TOP_BAR_HEIGHT;

  if (groupLoading) {
    return (
      <>
        <Stack.Screen options={{ headerShown: false }} />
        <View
          style={[
            styles.container,
            { backgroundColor: theme.colors.background },
          ]}
        >
          <AwardFormSkeleton top={contentTop} />
          <FloatingTopBar onBack={() => router.back()} />
        </View>
      </>
    );
  }

  if (!group || !canCreateAward) {
    return (
      <>
        <Stack.Screen options={{ headerShown: false }} />
        <StatusView
          icon={!group ? "alert-circle-outline" : "lock-closed"}
          color={theme.colors.onSurfaceVariant}
          title={!group ? t("home.notFound.title") : t("common.noPermission")}
          message={
            !group
              ? t("award.create.groupLoadFailed")
              : t("award.create.onlyAdmins")
          }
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

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <BlurTargetView
        ref={backgroundRef}
        style={[styles.container, { backgroundColor: theme.colors.background }]}
      >
        <ScrollView
          contentContainerStyle={[styles.content, { paddingTop: contentTop }]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.titleWrapper}>
            <StepTitle
              main={t("award.create.titleMain")}
              accent={t("award.titleAccent")}
            />
          </View>

          <AwardIdentityFields
            icon={selectedIcon}
            name={name}
            onChangeName={setName}
            description={description}
            onChangeDescription={setDescription}
            autoFocus
          />

          <AwardIconPicker value={selectedIcon} onChange={setSelectedIcon} />

          <VoteTypePicker
            value={selectedVoteType}
            onChange={setSelectedVoteType}
          />

          {needsNominees && (
            <NomineePicker
              members={activeMembers}
              selected={selectedNominees}
              currentUserId={user?.id}
              onToggle={toggleNominee}
            />
          )}

          <VotingOptions
            voteType={selectedVoteType}
            allowVoteChange={allowVoteChange}
            onAllowVoteChange={setAllowVoteChange}
            nomineesCanVote={nomineesCanVote}
            onNomineesCanVote={setNomineesCanVote}
            allowSelfVote={allowSelfVote}
            onAllowSelfVote={setAllowSelfVote}
          />
        </ScrollView>

        {/* El botón se queda pegado encima del teclado; lo de arriba se desplaza si no cabe */}
        <KeyboardFooter aboveSafeArea={false}>
          <CTAButton
            title={t("award.create.submit")}
            loadingText={t("common.creating")}
            iconName="checkmark"
            onPress={handleCreate}
            loading={loading}
            disabled={!canSubmit}
            backgroundColor={
              canSubmit ? theme.colors.primary : theme.colors.surfaceVariant
            }
            textColor={
              canSubmit ? theme.colors.onPrimary : theme.colors.onSurfaceVariant
            }
          />
        </KeyboardFooter>

        <FloatingTopBar onBack={() => router.back()} />
      </BlurTargetView>

      <ConfirmDialog
        visible={!!errorMessage}
        title={t("award.create.failed")}
        message={errorMessage ?? ""}
        type="error"
        confirmText="OK"
        showCancel={false}
        onConfirm={() => setErrorMessage(null)}
        onCancel={() => setErrorMessage(null)}
        blurTargetRef={backgroundRef}
      />
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: {
    paddingHorizontal: 24,
    paddingBottom: 24,
  },
  // El título compartido trae su propio margen lateral
  titleWrapper: {
    marginHorizontal: -24,
    marginBottom: 12,
  },
});
