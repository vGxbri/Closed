/**
 * Piezas de Planes
 * Categorías de los planes, tarjeta de resumen con el progreso del grupo, filtro por
 * categoría y fila de plan con su casilla para la lista agrupada.
 */

import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { Image } from "expo-image";
import React from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import SquircleView from "react-native-fast-squircle";
import { Text, useTheme } from "react-native-paper";

import { LIST_ICON_SIZE } from "@/components/ui/ListSection";
import { useWidgetTone, WidgetWatermark } from "@/components/widgets/visuals";
import { BucketListCategory, BucketListItem } from "@/types/database";
import { formatDate } from "@/lib/format";
import { t } from "@/lib/i18n";

export const PLAN_CATEGORIES: {
  key: BucketListCategory;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
}[] = [
  // La etiqueta se lee al pintar, en el idioma del momento
  {
    key: "restaurants",
    get label() {
      return t("planes.categories.restaurants");
    },
    icon: "restaurant-outline",
  },
  {
    key: "travel",
    get label() {
      return t("planes.categories.travel");
    },
    icon: "airplane-outline",
  },
  {
    key: "movies",
    get label() {
      return t("planes.categories.movies");
    },
    icon: "film-outline",
  },
  {
    key: "gifts",
    get label() {
      return t("planes.categories.gifts");
    },
    icon: "gift-outline",
  },
  {
    key: "other",
    get label() {
      return t("planes.categories.other");
    },
    icon: "bulb-outline",
  },
];

export const planCategory = (key: BucketListCategory) =>
  PLAN_CATEGORIES.find((c) => c.key === key) ??
  PLAN_CATEGORIES[PLAN_CATEGORIES.length - 1];

// El separador nace tras la casilla: margen de la fila + casilla + hueco
export const PLAN_SEPARATOR_INSET = 16 + 26 + 12;

interface SummaryProps {
  pending: number;
  completed: number;
}

// Tarjeta de resumen: lo que queda por hacer y una barra con lo ya hecho, como en el inicio
export function PlanesSummary({ pending, completed }: SummaryProps) {
  const theme = useTheme();
  const blue = useWidgetTone("blue");
  const total = pending + completed;
  const detail =
    completed === 0
      ? t("planes.summary.noneDone")
      : t("planes.summary.doneOf", { count: total, completed });

  return (
    <View
      accessible
      accessibilityLabel={`${t("planes.pending")}: ${pending}. ${detail}`}
    >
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
          icon="compass-outline"
          color={blue.accent}
          size={132}
          wide
        />
        <Text
          style={[
            styles.summaryLabel,
            { color: theme.colors.onSurfaceVariant },
          ]}
        >
          {pending === 0 ? t("planes.summary.allDone") : t("planes.pending")}
        </Text>
        <Text style={[styles.summaryValue, { color: theme.colors.onSurface }]}>
          {pending}
        </Text>
        <View style={[styles.bar, { backgroundColor: blue.chip }]}>
          <View
            style={[
              styles.barFill,
              {
                width: `${Math.max(total ? (completed / total) * 100 : 0, 2)}%`,
                backgroundColor: blue.accent,
              },
            ]}
          />
        </View>
        <Text
          style={[
            styles.summaryDetail,
            { color: theme.colors.onSurfaceVariant },
          ]}
        >
          {detail}
        </Text>
      </SquircleView>
    </View>
  );
}

interface CategoryFilterProps {
  value: BucketListCategory | null;
  onChange: (category: BucketListCategory | null) => void;
}

// Filtro por categoría: cápsulas neutras; la elegida, tintada con el verde de la marca
export function PlanCategoryFilter({ value, onChange }: CategoryFilterProps) {
  const theme = useTheme();
  const neutralFill = theme.dark
    ? "rgba(255,255,255,0.08)"
    : "rgba(0,0,0,0.05)";
  const options: {
    key: BucketListCategory | null;
    label: string;
    icon?: keyof typeof Ionicons.glyphMap;
  }[] = [{ key: null, label: t("planes.all") }, ...PLAN_CATEGORIES];

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.filterContent}
      style={styles.filter}
      accessibilityRole="radiogroup"
    >
      {options.map((option) => {
        const selected = value === option.key;
        return (
          <Pressable
            key={option.key ?? "all"}
            onPress={() => {
              if (selected) return;
              Haptics.selectionAsync();
              onChange(option.key);
            }}
            accessibilityRole="radio"
            accessibilityLabel={option.label}
            accessibilityState={{ checked: selected }}
            style={({ pressed }) => [
              styles.filterChip,
              {
                backgroundColor: selected
                  ? `${theme.colors.primary}1F`
                  : neutralFill,
                opacity: pressed ? 0.6 : 1,
              },
            ]}
          >
            {option.icon && (
              <Ionicons
                name={option.icon}
                size={15}
                color={
                  selected
                    ? theme.colors.primary
                    : theme.colors.onSurfaceVariant
                }
              />
            )}
            <Text
              style={[
                styles.filterLabel,
                {
                  color: selected
                    ? theme.colors.primary
                    : theme.colors.onSurface,
                },
              ]}
            >
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

interface PlanRowProps {
  item: BucketListItem;
  onToggle: (item: BucketListItem) => void;
  onLongPress: (item: BucketListItem) => void;
}

const formatDoneDate = (iso: string) =>
  formatDate(iso, {
    day: "numeric",
    month: "short",
  });

// Fila de plan: casilla, título y nota, y a la derecha su foto o la ficha de su categoría
export const PlanRow = React.memo<PlanRowProps>(
  ({ item, onToggle, onLongPress }) => {
    const theme = useTheme();
    const blue = useWidgetTone("blue");
    const category = planCategory(item.category);
    const done = item.is_completed;

    const subtitle = [
      done && item.completed_at
        ? t("planes.row.doneOn", { date: formatDoneDate(item.completed_at) })
        : null,
      item.description?.trim() || (done ? null : category.label),
    ]
      .filter(Boolean)
      .join(" · ");

    return (
      <Pressable
        onPress={() => onToggle(item)}
        onLongPress={() => onLongPress(item)}
        delayLongPress={400}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: done }}
        accessibilityLabel={`${item.title}. ${category.label}${
          subtitle ? `. ${subtitle}` : ""
        }`}
        accessibilityHint={t("planes.row.longPressHint")}
        accessibilityActions={[
          { name: "longpress", label: t("common.moreOptions") },
        ]}
        onAccessibilityAction={(event) => {
          if (event.nativeEvent.actionName === "longpress") onLongPress(item);
        }}
        style={({ pressed }) => [styles.row, { opacity: pressed ? 0.55 : 1 }]}
      >
        <Ionicons
          name={done ? "checkmark-circle" : "ellipse-outline"}
          size={26}
          color={done ? theme.colors.primary : theme.colors.outline}
        />

        <View style={styles.rowText}>
          <Text
            style={[
              styles.rowTitle,
              {
                color: done
                  ? theme.colors.onSurfaceVariant
                  : theme.colors.onSurface,
                textDecorationLine: done ? "line-through" : "none",
              },
            ]}
            numberOfLines={2}
          >
            {item.title}
          </Text>
          {subtitle ? (
            <Text
              style={[
                styles.rowSubtitle,
                { color: theme.colors.onSurfaceVariant },
              ]}
              numberOfLines={1}
            >
              {subtitle}
            </Text>
          ) : null}
        </View>

        {item.image_url ? (
          <SquircleView style={styles.thumb} cornerSmoothing={1}>
            <Image
              source={{ uri: item.image_url }}
              style={styles.thumbImage}
              contentFit="cover"
              transition={200}
              accessible={false}
            />
          </SquircleView>
        ) : (
          <SquircleView
            style={[styles.chip, { backgroundColor: `${blue.accent}1F` }]}
            cornerSmoothing={1}
          >
            <Ionicons name={category.icon} size={18} color={blue.text} />
          </SquircleView>
        )}
      </Pressable>
    );
  },
);

PlanRow.displayName = "PlanRow";

const styles = StyleSheet.create({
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
  bar: {
    height: 6,
    borderRadius: 3,
    overflow: "hidden",
    marginTop: 8,
    marginRight: 90,
  },
  barFill: {
    height: "100%",
    borderRadius: 3,
  },
  summaryDetail: {
    fontFamily: "Archivo-Regular",
    fontSize: 14,
    marginTop: 8,
  },

  filter: {
    marginHorizontal: -24,
    marginTop: 16,
  },
  filterContent: {
    gap: 8,
    paddingHorizontal: 24,
  },
  filterChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    height: 36,
    paddingHorizontal: 14,
    borderRadius: 18,
  },
  filterLabel: {
    fontFamily: "Archivo-SemiBold",
    fontSize: 14,
  },

  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 64,
    paddingHorizontal: 16,
    paddingVertical: 10,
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
  chip: {
    width: LIST_ICON_SIZE,
    height: LIST_ICON_SIZE,
    borderRadius: LIST_ICON_SIZE * 0.35,
    justifyContent: "center",
    alignItems: "center",
  },
  thumb: {
    width: 44,
    height: 44,
    borderRadius: 12,
    overflow: "hidden",
  },
  thumbImage: {
    width: 44,
    height: 44,
  },
});
