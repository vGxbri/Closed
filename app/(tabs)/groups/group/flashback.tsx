/**
 * Widget Flashback
 * Fiesta programada o pendiente de revelar, con su cuenta atrás y horario, y los flashbacks
 * ya revelados del grupo en bloques agrupados.
 */
import { BlurTargetView } from "expo-blur";
import * as Haptics from "expo-haptics";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useFocusEffect } from "expo-router/react-navigation";
import React, { useCallback, useEffect, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { useTheme } from "react-native-paper";
import Animated, { FadeInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { CreatePartySheet } from "@/components/flashback/CreatePartySheet";
import {
  FlashbackEmpty,
  FlashbackFeatureRow,
  FlashbackInfoRow,
  FlashbackPartyRow,
  FlashbackRowSeparator,
  FlashbackSection,
  FlashbackSkeleton,
  FlashbackSummary,
  formatCountdown,
  formatPartyDateTime,
  INFO_SEPARATOR_INSET,
  plural,
  useCountdown,
} from "@/components/flashback/FlashbackRows";
import { CircleButton } from "@/components/ui/CircleButton";
import { CTAButton } from "@/components/ui/CTAButton";
import { FloatingTopBar, TOP_BAR_HEIGHT } from "@/components/ui/FloatingTopBar";
import { StepTitle } from "@/components/ui/StepTitle";
import { useGroup } from "@/hooks";
import { flashbackService } from "@/services/flashback.service";
import { FlashbackPartyWithDetails } from "@/types/database";

const FEATURES: {
  icon: "camera-outline" | "film-outline" | "eye-outline";
  title: string;
  description: string;
}[] = [
  {
    icon: "camera-outline",
    title: "Fotos a ciegas",
    description: "Nadie ve las fotos hasta que se revelan.",
  },
  {
    icon: "film-outline",
    title: "Carrete limitado",
    description: "24 o 36 fotos para todos, como en una cámara de verdad.",
  },
  {
    icon: "eye-outline",
    title: "Revelado sorpresa",
    description: "Revivid la noche al día siguiente, todas a la vez.",
  },
];

export default function FlashbackScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const theme = useTheme();
  const backgroundRef = React.useRef(null);
  const { group, isAdmin } = useGroup(id);

  const canCreateParty =
    isAdmin || (group?.settings?.allow_member_create_flashback_party ?? true);

  const [party, setParty] = useState<FlashbackPartyWithDetails | null>(null);
  const [archivedParties, setArchivedParties] = useState<
    FlashbackPartyWithDetails[]
  >([]);
  const [isLoading, setIsLoading] = useState(true);
  const [showCreateSheet, setShowCreateSheet] = useState(false);

  // El esqueleto solo sale en la primera carga: al volver se refresca por detrás
  const loadParty = useCallback(async () => {
    if (!id) return;
    try {
      const [active, archived] = await Promise.all([
        flashbackService.getActiveParty(id),
        flashbackService.getPartyArchive(id),
      ]);
      setParty(active);
      setArchivedParties(archived);
    } catch {
    } finally {
      setIsLoading(false);
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      loadParty();
    }, [loadParty]),
  );

  // La fiesta en marcha abre la cámara, y la recién revelada, sus fotos
  useEffect(() => {
    if (!party || isLoading) return;

    if (party.status === "active") {
      router.replace({
        pathname: "/groups/group/flashbackCamera",
        params: { id, partyId: party.id },
      } as any);
    } else if (party.status === "revealing") {
      router.replace({
        pathname: "/groups/group/flashbackParty",
        params: { id, partyId: party.id },
      } as any);
    }
  }, [party, isLoading, router, id]);

  const status = party?.status ?? null;
  const pending =
    status === "scheduled" || status === "film_used" ? party : null;
  const countdown = useCountdown(
    status === "scheduled"
      ? party!.starts_at
      : status === "film_used"
        ? party!.reveals_at
        : null,
  );

  const revealed = archivedParties.filter((p) => p.id !== party?.id);
  const revealedPhotos = revealed.reduce((sum, p) => sum + p.photos_count, 0);
  // Solo una fiesta a la vez: mientras haya una programada no se crea otra
  const canCreateNow = canCreateParty && status !== "scheduled";

  const handleOpenParty = useCallback(
    (target: FlashbackPartyWithDetails) => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      router.push({
        pathname: "/groups/group/flashbackParty",
        params: { id, partyId: target.id },
      } as any);
    },
    [router, id],
  );

  const openCreate = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setShowCreateSheet(true);
  };

  const renderPending = (current: FlashbackPartyWithDetails) => {
    const scheduled = current.status === "scheduled";

    return (
      <>
        <Animated.View entering={FadeInDown.duration(400)}>
          <FlashbackSummary
            icon={scheduled ? "time-outline" : "film-outline"}
            label={scheduled ? "Empieza en" : "Se revela en"}
            value={formatCountdown(countdown)}
            detail={
              scheduled
                ? current.name
                : `${current.name} · ${plural(current.photos_count, "foto", "fotos")}`
            }
            emphasized
          />
        </Animated.View>

        <FlashbackSection
          title="Horario"
          delay={60}
          footer={
            scheduled
              ? "Cuando empiece, la cámara se abre al entrar en Flashback."
              : "El carrete está cerrado. Nadie ve las fotos hasta la hora del revelado."
          }
        >
          <FlashbackInfoRow
            icon="play-outline"
            label="Empieza"
            value={formatPartyDateTime(current.starts_at)}
          />
          <FlashbackRowSeparator inset={INFO_SEPARATOR_INSET} />
          <FlashbackInfoRow
            icon="stop-outline"
            label="Termina"
            value={formatPartyDateTime(current.ends_at)}
          />
          <FlashbackRowSeparator inset={INFO_SEPARATOR_INSET} />
          <FlashbackInfoRow
            icon="eye-outline"
            label="Se revela"
            value={formatPartyDateTime(current.reveals_at)}
          />
          <FlashbackRowSeparator inset={INFO_SEPARATOR_INSET} />
          <FlashbackInfoRow
            icon="film-outline"
            label="Carrete"
            value={plural(current.photo_limit, "foto", "fotos")}
          />
        </FlashbackSection>
      </>
    );
  };

  const renderIntro = () => (
    <>
      <FlashbackEmpty
        icon="camera-outline"
        title="Sin flashbacks"
        message="Una cámara desechable compartida para vuestra próxima fiesta."
      >
        {canCreateNow && (
          <CTAButton
            title="Crear flashback"
            iconName="add"
            onPress={openCreate}
          />
        )}
      </FlashbackEmpty>

      <FlashbackSection title="Cómo funciona" delay={120}>
        {FEATURES.map((feature, index) => (
          <React.Fragment key={feature.icon}>
            {index > 0 && <FlashbackRowSeparator />}
            <FlashbackFeatureRow {...feature} />
          </React.Fragment>
        ))}
      </FlashbackSection>
    </>
  );

  const renderContent = () => {
    // Mientras carga o mientras se abre la cámara o el revelado
    if (
      (isLoading && !party && archivedParties.length === 0) ||
      status === "active" ||
      status === "revealing"
    ) {
      return <FlashbackSkeleton />;
    }

    return (
      <>
        {pending ? (
          renderPending(pending)
        ) : revealed.length > 0 ? (
          <Animated.View entering={FadeInDown.duration(400)}>
            <FlashbackSummary
              icon="images-outline"
              label="Flashbacks"
              value={String(revealed.length)}
              detail={`${plural(revealedPhotos, "foto revelada", "fotos reveladas")}`}
            />
          </Animated.View>
        ) : (
          renderIntro()
        )}

        {revealed.length > 0 && (
          <FlashbackSection
            title="Revelados"
            aside={String(revealed.length)}
            delay={120}
          >
            {revealed.map((item, index) => (
              <React.Fragment key={item.id}>
                {index > 0 && <FlashbackRowSeparator />}
                <FlashbackPartyRow party={item} onPress={handleOpenParty} />
              </React.Fragment>
            ))}
          </FlashbackSection>
        )}
      </>
    );
  };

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
            {
              paddingTop: insets.top + TOP_BAR_HEIGHT,
              paddingBottom: 32 + insets.bottom,
            },
          ]}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.titleWrapper}>
            <StepTitle main="Flashback del" accent="grupo" />
          </View>

          {renderContent()}
        </ScrollView>

        <FloatingTopBar
          onBack={() => router.back()}
          right={
            canCreateNow && (pending || revealed.length > 0) ? (
              <CircleButton
                icon="add"
                label="Crear flashback"
                onPress={openCreate}
              />
            ) : undefined
          }
        />
      </BlurTargetView>

      <CreatePartySheet
        visible={showCreateSheet}
        onDismiss={() => setShowCreateSheet(false)}
        groupId={id!}
        onCreated={loadParty}
        blurTarget={backgroundRef}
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
