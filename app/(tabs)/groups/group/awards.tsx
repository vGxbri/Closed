/**
 * Widget Premios del grupo
 * Resumen de la votación en curso y lista de premios activos y completados en bloques agrupados.
 */
import { BlurTargetView } from "expo-blur";
import * as Haptics from "expo-haptics";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useFocusEffect } from "expo-router/react-navigation";
import React, { useCallback, useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import SquircleView from "react-native-fast-squircle";
import { Text, useTheme } from "react-native-paper";
import Animated, { FadeInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  AwardRow,
  AwardRowSeparator,
  AwardSection,
  AwardsEmpty,
  AwardsSkeleton,
  formatTimeLeft,
} from "@/components/award/AwardRows";
import { CircleButton } from "@/components/ui/CircleButton";
import { CTAButton } from "@/components/ui/CTAButton";
import { FloatingTopBar, TOP_BAR_HEIGHT } from "@/components/ui/FloatingTopBar";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { StepTitle } from "@/components/ui/StepTitle";
import { useWidgetTone, WidgetWatermark } from "@/components/widgets/visuals";
import { useGroup, useGroupAwards } from "@/hooks";
import { useRefreshOnFocus } from "@/hooks/useRefreshOnFocus";
import { realtimeChannel } from "@/lib/realtime";
import { Award, AwardStatus } from "@/types/database";
import { t } from "@/lib/i18n";

type TabKey = "active" | "completed";

const tabs = (): { value: TabKey; label: string }[] => [
  { value: "active", label: t("award.list.tabActive") },
  { value: "completed", label: t("award.list.tabCompleted") },
];

// Bloques de la pestaña de activos, primero lo que pide hacer algo
const activeSections = (): { status: AwardStatus; title: string }[] => [
  { status: "voting", title: t("home.premios.voting") },
  { status: "nominations", title: t("award.list.nominations") },
  { status: "draft", title: t("award.list.drafts") },
];

const endTime = (date: string | null) =>
  date ? new Date(date).getTime() : Infinity;

export default function AwardsListScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const theme = useTheme();
  const amber = useWidgetTone("amber");

  const [activeTab, setActiveTab] = useState<TabKey>("active");

  const { group, isAdmin } = useGroup(id);
  const { awards, isLoading, refetch } = useGroupAwards(id);

  // Al volver de un premio se refresca sin esqueleto: la lista sigue a la vista
  useRefreshOnFocus(refetch);

  useFocusEffect(
    useCallback(() => {
      if (!id) return;

      const subscription = realtimeChannel(`awards-list-realtime:${id}`)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "awards",
            filter: `group_id=eq.${id}`,
          },
          () => {
            refetch();
          },
        )
        .subscribe();

      return () => {
        subscription.unsubscribe();
      };
    }, [id, refetch]),
  );

  const canCreate = isAdmin || group?.settings?.allow_member_nominations;

  const activeAwards = useMemo(
    () =>
      awards.filter((a) => a.status !== "completed" && a.status !== "archived"),
    [awards],
  );

  const completedAwards = useMemo(
    () => awards.filter((a) => a.status === "completed"),
    [awards],
  );

  // Primero la votación que antes termina, como en la tarjeta del widget
  const votingAwards = useMemo(
    () =>
      activeAwards
        .filter((a) => a.status === "voting")
        .sort((a, b) => endTime(a.voting_end_at) - endTime(b.voting_end_at)),
    [activeAwards],
  );

  const handleAwardPress = useCallback(
    (award: Award) => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      router.push({
        pathname: "/groups/award/[id]",
        params: { id: award.id, groupId: id },
      } as any);
    },
    [router, id],
  );

  const handleCreatePress = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    router.push({
      pathname: "/groups/award/create",
      params: { groupId: id },
    } as any);
  }, [router, id]);

  const renderRows = (list: Award[]) =>
    list.map((award, index) => (
      <React.Fragment key={award.id}>
        {index > 0 && <AwardRowSeparator />}
        <AwardRow award={award} onPress={handleAwardPress} />
      </React.Fragment>
    ));

  const renderActiveTab = () => {
    if (activeAwards.length === 0) {
      return (
        <AwardsEmpty
          icon="trophy-outline"
          title={t("award.list.noActive")}
          message={t("award.list.noActiveMessage")}
        >
          {canCreate && (
            <CTAButton
              title={t("award.create.submit")}
              iconName="add"
              onPress={handleCreatePress}
            />
          )}
        </AwardsEmpty>
      );
    }

    return activeSections().map(({ status, title }, sectionIndex) => {
      const list =
        status === "voting"
          ? votingAwards
          : activeAwards.filter((a) => a.status === status);
      if (list.length === 0) return null;
      return (
        <AwardSection key={status} title={title} delay={sectionIndex * 50}>
          {renderRows(list)}
        </AwardSection>
      );
    });
  };

  const renderCompletedTab = () => {
    if (completedAwards.length === 0) {
      return (
        <AwardsEmpty
          icon="ribbon-outline"
          title={t("award.list.noCompleted")}
          message={t("award.list.noCompletedMessage")}
        />
      );
    }

    return <AwardSection>{renderRows(completedAwards)}</AwardSection>;
  };

  // Resumen: la votación en curso, como en la tarjeta del widget en el inicio del grupo
  const current = votingAwards[0];
  const others = votingAwards.length - 1;
  const summary = current
    ? {
        label: t("home.premios.voting"),
        value: current.name,
        detail: [
          formatTimeLeft(current.voting_end_at) ?? t("time.votingOpen"),
          others > 0 ? t("award.list.more", { count: others }) : null,
        ]
          .filter(Boolean)
          .join(" · "),
      }
    : {
        label: t("widgets.premios.name"),
        value: String(awards.length),
        detail: `${t("award.list.activeCount", { count: activeAwards.length })} · ${t(
          "award.list.completedCount",
          { count: completedAwards.length },
        )}`,
      };

  const summaryCard = (
    <SquircleView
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
        icon="trophy-outline"
        color={amber.accent}
        emphasized={!!current}
        size={132}
        wide
      />
      <Text
        style={[
          styles.summaryLabel,
          { color: current ? amber.text : theme.colors.onSurfaceVariant },
        ]}
      >
        {summary.label}
      </Text>
      <Text
        style={[
          current ? styles.summaryName : styles.summaryValue,
          { color: theme.colors.onSurface },
        ]}
        numberOfLines={2}
      >
        {summary.value}
      </Text>
      <Text
        style={[styles.summaryDetail, { color: theme.colors.onSurfaceVariant }]}
      >
        {summary.detail}
      </Text>
    </SquircleView>
  );

  return (
    <BlurTargetView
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
          <StepTitle
            main={t("award.list.titleMain")}
            accent={t("award.list.titleAccent")}
          />
        </View>

        {!isLoading && awards.length > 0 && (
          <Animated.View entering={FadeInDown.duration(400)}>
            {current ? (
              <Pressable
                onPress={() => handleAwardPress(current)}
                accessibilityRole="button"
                accessibilityLabel={`${summary.label}: ${summary.value}. ${summary.detail}`}
                accessibilityHint={t("award.list.openToVote")}
                style={({ pressed }) => ({
                  transform: [{ scale: pressed ? 0.98 : 1 }],
                })}
              >
                {summaryCard}
              </Pressable>
            ) : (
              <View
                accessible
                accessibilityLabel={`${summary.label}: ${summary.value}. ${summary.detail}`}
              >
                {summaryCard}
              </View>
            )}
          </Animated.View>
        )}

        <Animated.View
          entering={FadeInDown.duration(400).delay(60)}
          style={styles.tabs}
        >
          <SegmentedControl
            options={tabs()}
            value={activeTab}
            onChange={setActiveTab}
          />
        </Animated.View>

        {isLoading ? (
          <AwardsSkeleton />
        ) : (
          <View>
            {activeTab === "active" && renderActiveTab()}
            {activeTab === "completed" && renderCompletedTab()}
          </View>
        )}
      </ScrollView>

      <FloatingTopBar
        onBack={() => router.back()}
        right={
          canCreate ? (
            <CircleButton
              icon="add"
              label={t("award.create.submit")}
              onPress={handleCreatePress}
            />
          ) : undefined
        }
      />
    </BlurTargetView>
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
    fontSize: 34,
    lineHeight: 42,
    marginTop: 2,
    marginRight: 90,
    fontVariant: ["tabular-nums"],
  },
  summaryName: {
    fontFamily: "Archivo-Bold",
    fontSize: 24,
    lineHeight: 30,
    marginTop: 4,
    marginRight: 90,
  },
  summaryDetail: {
    fontFamily: "Archivo-Regular",
    fontSize: 14,
    marginTop: 2,
  },

  tabs: {
    marginTop: 20,
  },
});
