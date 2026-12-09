/**
 * Editar premio
 * Cambia nombre, icono, descripción y opciones de votación de un premio existente.
 */
import { BlurTargetView } from "expo-blur";
import * as Haptics from "expo-haptics";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import {
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { useTheme } from "react-native-paper";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  AwardFormSkeleton,
  AwardIconPicker,
  AwardIdentityFields,
  VoteTypeSummary,
  VotingOptions,
} from "@/components/award/AwardForm";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { CTAButton } from "@/components/ui/CTAButton";
import { FloatingTopBar, TOP_BAR_HEIGHT } from "@/components/ui/FloatingTopBar";
import { SaveButton } from "@/components/ui/SaveButton";
import { useSnackbar } from "@/components/ui/SnackbarContext";
import { StatusView } from "@/components/ui/StatusView";
import { StepTitle } from "@/components/ui/StepTitle";
import { defaultAwardIcon, IconName } from "@/constants/icons";
import { awardsService } from "@/services";
import { Award } from "@/types/database";

export default function EditAwardScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const theme = useTheme();
  const { showSnackbar } = useSnackbar();
  const backgroundRef = React.useRef(null);

  const [award, setAward] = useState<Award | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [selectedIcon, setSelectedIcon] = useState<IconName>(defaultAwardIcon);
  const [nomineesCanVote, setNomineesCanVote] = useState(false);
  const [allowSelfVote, setAllowSelfVote] = useState(false);
  const [allowVoteChange, setAllowVoteChange] = useState(false);

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [discardVisible, setDiscardVisible] = useState(false);

  useEffect(() => {
    const loadAward = async () => {
      try {
        const data = await awardsService.getAwardById(id);
        if (data) {
          setAward(data);
          setName(data.name);
          setDescription(data.description || "");
          setSelectedIcon((data.icon as IconName) || defaultAwardIcon);
          if (data.voting_settings) {
            setNomineesCanVote(data.voting_settings.nominees_can_vote || false);
            setAllowSelfVote(data.voting_settings.allow_self_vote || false);
            setAllowVoteChange(data.voting_settings.allow_vote_change || false);
          }
        }
      } catch {
        showSnackbar("No se pudo cargar el premio", "error");
      } finally {
        setLoading(false);
      }
    };
    loadAward();
  }, [id, showSnackbar]);

  const hasUnsavedChanges =
    !!award &&
    (name.trim() !== award.name ||
      description.trim() !== (award.description || "") ||
      selectedIcon !== ((award.icon as IconName) || defaultAwardIcon) ||
      allowVoteChange !== !!award.voting_settings?.allow_vote_change ||
      nomineesCanVote !== !!award.voting_settings?.nominees_can_vote ||
      allowSelfVote !== !!award.voting_settings?.allow_self_vote);

  const handleBack = useCallback(() => {
    if (hasUnsavedChanges && !saving) {
      setDiscardVisible(true);
    } else {
      router.back();
    }
  }, [hasUnsavedChanges, saving, router]);

  const handleSave = useCallback(async () => {
    if (!award) return;
    if (!name.trim()) {
      setErrorMessage("El premio necesita un nombre.");
      return;
    }

    try {
      setSaving(true);
      Keyboard.dismiss();

      await awardsService.updateAward(id, {
        name: name.trim(),
        description: description.trim() || null,
        icon: selectedIcon,
        voting_settings: {
          ...award.voting_settings,
          allow_vote_change: allowVoteChange,
          ...(award.vote_type === "person" && {
            nominees_can_vote: nomineesCanVote,
            allow_self_vote: nomineesCanVote && allowSelfVote,
          }),
        },
      });

      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      showSnackbar("Premio actualizado", "success");
      router.back();
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "Revisa la conexión e inténtalo de nuevo.",
      );
    } finally {
      setSaving(false);
    }
  }, [
    award,
    id,
    name,
    description,
    selectedIcon,
    allowVoteChange,
    nomineesCanVote,
    allowSelfVote,
    router,
    showSnackbar,
  ]);

  // Deja sitio a la barra flotante, que va por encima del contenido
  const contentTop = insets.top + TOP_BAR_HEIGHT;

  if (loading) {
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

  if (!award) {
    return (
      <>
        <Stack.Screen options={{ headerShown: false }} />
        <StatusView
          icon="trophy-outline"
          color={theme.colors.onSurfaceVariant}
          title="Premio no encontrado"
          message="No hemos podido cargar este premio. Puede que lo hayan eliminado."
          onClose={() => router.back()}
        >
          <CTAButton
            title="Volver"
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
        {/* En iOS el propio ScrollView esquiva el teclado y deja a la vista el campo activo */}
        <KeyboardAvoidingView
          style={styles.container}
          behavior="height"
          enabled={Platform.OS === "android"}
        >
          <ScrollView
            contentContainerStyle={[
              styles.content,
              { paddingTop: contentTop, paddingBottom: 32 + insets.bottom },
            ]}
            keyboardShouldPersistTaps="handled"
            automaticallyAdjustKeyboardInsets
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.titleWrapper}>
              <StepTitle main="Editar" accent="premio" />
            </View>

            <AwardIdentityFields
              icon={selectedIcon}
              name={name}
              onChangeName={setName}
              description={description}
              onChangeDescription={setDescription}
            />

            <AwardIconPicker value={selectedIcon} onChange={setSelectedIcon} />

            <VoteTypeSummary value={award.vote_type} />

            <VotingOptions
              voteType={award.vote_type}
              allowVoteChange={allowVoteChange}
              onAllowVoteChange={setAllowVoteChange}
              nomineesCanVote={nomineesCanVote}
              onNomineesCanVote={setNomineesCanVote}
              allowSelfVote={allowSelfVote}
              onAllowSelfVote={setAllowSelfVote}
              delay={160}
            />
          </ScrollView>
        </KeyboardAvoidingView>

        <FloatingTopBar
          onBack={handleBack}
          right={
            hasUnsavedChanges && (
              <SaveButton onPress={handleSave} saving={saving} />
            )
          }
        />
      </BlurTargetView>

      <ConfirmDialog
        visible={discardVisible}
        title="Descartar cambios"
        message="Tienes cambios sin guardar. ¿Seguro que quieres salir?"
        type="warning"
        confirmText="Salir sin guardar"
        cancelText="Cancelar"
        onConfirm={() => {
          setDiscardVisible(false);
          router.back();
        }}
        onCancel={() => setDiscardVisible(false)}
        blurTargetRef={backgroundRef}
      />

      <ConfirmDialog
        visible={!!errorMessage}
        title="No se pudo guardar"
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
  content: { paddingHorizontal: 24 },
  // El título compartido trae su propio margen lateral
  titleWrapper: {
    marginHorizontal: -24,
    marginBottom: 12,
  },
});
