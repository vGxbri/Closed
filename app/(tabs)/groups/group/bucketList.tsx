/**
 * Widget Planes
 * Lo que el grupo quiere hacer junto: resumen del progreso, pestañas Por hacer y Hechos,
 * filtro por categoría y lista agrupada donde cada plan se marca con su casilla.
 */
import { BlurTargetView } from "expo-blur";
import * as Haptics from "expo-haptics";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { Text, useTheme } from "react-native-paper";
import Animated, { FadeInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  PLAN_SEPARATOR_INSET,
  PlanCategoryFilter,
  planCategory,
  PlanesSummary,
  PlanRow,
} from "@/components/planes/PlanRows";
import { CircleButton } from "@/components/ui/CircleButton";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { CTAButton } from "@/components/ui/CTAButton";
import { FloatingTopBar, TOP_BAR_HEIGHT } from "@/components/ui/FloatingTopBar";
import {
  ListEmpty,
  ListSection,
  ListSeparator,
  ListSkeleton,
} from "@/components/ui/ListSection";
import { MenuOption, OptionsMenu } from "@/components/ui/OptionsMenu";
import {
  SegmentedControl,
  SegmentOption,
} from "@/components/ui/SegmentedControl";
import { useSnackbar } from "@/components/ui/SnackbarContext";
import { StepTitle } from "@/components/ui/StepTitle";
import { useBucketList } from "@/hooks/useBucketList";
import { BucketListItem } from "@/types/database";

type TabKey = "pending" | "completed";

const TABS: SegmentOption<TabKey>[] = [
  { value: "pending", label: "Por hacer" },
  { value: "completed", label: "Hechos" },
];

export default function BucketListScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const theme = useTheme();
  const { showSnackbar } = useSnackbar();

  const backgroundRef = React.useRef(null);

  const [activeTab, setActiveTab] = useState<TabKey>("pending");
  const [menuItem, setMenuItem] = useState<BucketListItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<BucketListItem | null>(null);

  const {
    allItems,
    pendingItems,
    completedItems,
    isLoading,
    pendingCount,
    completedCount,
    activeCategory,
    setActiveCategory,
    toggleItem,
    deleteItem,
  } = useBucketList(id);

  const displayItems = activeTab === "pending" ? pendingItems : completedItems;

  const handleToggle = useCallback(
    async (item: BucketListItem) => {
      try {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        await toggleItem(item.id, item.is_completed);
      } catch {
        showSnackbar("No se pudo actualizar el plan", "error");
      }
    },
    [toggleItem, showSnackbar],
  );

  const handleLongPress = useCallback((item: BucketListItem) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setMenuItem(item);
  }, []);

  const handleDeleteConfirm = useCallback(async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleteTarget(null);
    try {
      await deleteItem(target.id);
      showSnackbar("Plan eliminado", "success");
    } catch {
      showSnackbar("No se pudo eliminar el plan", "error");
    }
  }, [deleteTarget, deleteItem, showSnackbar]);

  const handleCreate = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    router.push({
      pathname: "/groups/group/createBucketItem",
      params: { id },
    } as any);
  }, [router, id]);

  const menuOptions: MenuOption[] = menuItem
    ? [
        {
          label: menuItem.is_completed
            ? "Marcar como pendiente"
            : "Marcar como hecho",
          icon: menuItem.is_completed
            ? "arrow-undo-outline"
            : "checkmark-circle-outline",
          action: () => handleToggle(menuItem),
        },
        {
          label: "Eliminar plan",
          icon: "trash-outline",
          isDestructive: true,
          action: () => setDeleteTarget(menuItem),
        },
      ]
    : [];

  const sectionTitle = activeCategory
    ? planCategory(activeCategory).label
    : activeTab === "pending"
      ? "Por hacer"
      : "Hechos";

  const renderList = () => {
    if (displayItems.length === 0) {
      const message =
        activeTab === "pending"
          ? activeCategory
            ? "No hay nada pendiente en esta categoría."
            : "Lo tenéis todo hecho. Añadid el siguiente plan."
          : activeCategory
            ? "Aún no habéis hecho nada de esta categoría."
            : "Cuando marquéis un plan, aparecerá aquí como recuerdo.";
      return (
        <ListSection title={sectionTitle} delay={120}>
          <View style={styles.emptyRow} accessibilityLiveRegion="polite">
            <Text
              style={[
                styles.emptyText,
                { color: theme.colors.onSurfaceVariant },
              ]}
            >
              {message}
            </Text>
          </View>
        </ListSection>
      );
    }

    return (
      <ListSection
        title={sectionTitle}
        aside={String(displayItems.length)}
        delay={120}
        footer={
          activeTab === "pending"
            ? "Toca un plan para marcarlo como hecho. Mantenlo pulsado para más opciones."
            : undefined
        }
      >
        {displayItems.map((item, index) => (
          <React.Fragment key={item.id}>
            {index > 0 && <ListSeparator inset={PLAN_SEPARATOR_INSET} />}
            <PlanRow
              item={item}
              onToggle={handleToggle}
              onLongPress={handleLongPress}
            />
          </React.Fragment>
        ))}
      </ListSection>
    );
  };

  const renderContent = () => {
    if (isLoading) return <ListSkeleton rows={4} />;

    if (allItems.length === 0) {
      return (
        <ListEmpty
          icon="compass-outline"
          tone="blue"
          title="Sin planes todavía"
          message="Restaurantes, viajes, pelis o lo que queráis hacer juntos. Apuntadlo aquí y tachadlo cuando lo hagáis."
        >
          <CTAButton
            title="Añadir plan"
            iconName="add"
            onPress={handleCreate}
          />
        </ListEmpty>
      );
    }

    return (
      <>
        <Animated.View entering={FadeInDown.duration(400).delay(40)}>
          <PlanesSummary pending={pendingCount} completed={completedCount} />
        </Animated.View>

        <Animated.View
          entering={FadeInDown.duration(400).delay(80)}
          style={styles.controls}
        >
          <SegmentedControl
            options={TABS}
            value={activeTab}
            onChange={setActiveTab}
          />
          <PlanCategoryFilter
            value={activeCategory}
            onChange={setActiveCategory}
          />
        </Animated.View>

        {renderList()}
      </>
    );
  };

  return (
    <>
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
            <StepTitle main="Planes del" accent="grupo" />
          </View>

          {renderContent()}
        </ScrollView>

        <FloatingTopBar
          onBack={() => router.back()}
          right={
            !isLoading && allItems.length > 0 ? (
              <CircleButton
                icon="add"
                label="Añadir plan"
                onPress={handleCreate}
              />
            ) : undefined
          }
        />
      </BlurTargetView>

      <OptionsMenu
        visible={!!menuItem}
        title={menuItem?.title ?? ""}
        options={menuOptions}
        onDismiss={() => setMenuItem(null)}
        blurTarget={backgroundRef}
      />

      <ConfirmDialog
        visible={!!deleteTarget}
        title="Eliminar plan"
        message={`¿Eliminar «${deleteTarget?.title ?? ""}»? Desaparecerá para todo el grupo y no se puede deshacer.`}
        type="warning"
        confirmText="Eliminar"
        cancelText="Cancelar"
        onConfirm={handleDeleteConfirm}
        onCancel={() => setDeleteTarget(null)}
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
  controls: {
    marginTop: 20,
  },
  emptyRow: {
    minHeight: 52,
    justifyContent: "center",
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  emptyText: {
    fontFamily: "Archivo-Regular",
    fontSize: 16,
    lineHeight: 21,
  },
});
