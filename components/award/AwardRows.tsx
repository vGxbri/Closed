/**
 * Filas de premios
 * Bloques agrupados al estilo de iOS para la lista de premios del grupo, con los mismos
 * márgenes y tipografía que los de gastos.
 */

import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import SquircleView from "react-native-fast-squircle";
import { Text, useTheme } from "react-native-paper";
import Animated, { FadeInDown } from "react-native-reanimated";

import { useWidgetTone, WidgetWatermark } from "@/components/widgets/visuals";
import {
  defaultAwardIcon,
  getIconComponent,
  IconName,
} from "@/constants/icons";
import { Award } from "@/types/database";
import { formatDate } from "@/lib/format";
import { t } from "@/lib/i18n";

const ICON_SIZE = 36;
// El separador nace tras el icono: margen de la fila + icono + hueco
const ROW_SEPARATOR_INSET = 16 + ICON_SIZE + 12;

const VOTE_TYPES = ["person", "photo", "video", "audio", "text"] as const;

const voteTypeLabel = (type: string) =>
  t(
    `award.voteTypes.${
      (VOTE_TYPES as readonly string[]).includes(type)
        ? (type as (typeof VOTE_TYPES)[number])
        : "person"
    }.label`,
  );

/** Tiempo que le queda a un plazo, como en la tarjeta del widget en el inicio del grupo. */
export function formatTimeLeft(endsAt: string | null): string | null {
  if (!endsAt) return null;

  const hours = Math.floor(
    (new Date(endsAt).getTime() - Date.now()) / (60 * 60 * 1000),
  );
  if (hours < 0) return t("time.closing");
  if (hours < 1) return t("time.lessThanHourLeft");
  if (hours < 24) return t("time.hoursLeft", { count: hours });

  return t("time.daysLeft", { count: Math.floor(hours / 24) });
}

// Segunda línea de la fila: tipo de voto y el plazo, o la fecha en que terminó
function awardMeta(award: Award): string {
  const parts = [voteTypeLabel(award.vote_type)];

  if (award.status === "voting") {
    parts.push(formatTimeLeft(award.voting_end_at) ?? t("time.votingOpen"));
  } else if (award.status === "nominations") {
    parts.push(
      formatTimeLeft(award.nominations_end_at) ?? t("award.nominationsOpen"),
    );
  } else if (award.status === "draft") {
    parts.push(t("award.unpublished"));
  } else if (award.status === "completed") {
    const closedAt = award.completed_at ?? award.voting_end_at;
    if (closedAt) {
      parts.push(
        formatDate(closedAt, {
          day: "numeric",
          month: "short",
        }),
      );
    }
  }

  return parts.join(" · ");
}

interface AwardSectionProps {
  title?: string;
  /** Dato a la derecha del título, como el número de premios. */
  aside?: string;
  /** Texto de ayuda bajo el bloque, como los pies de sección de iOS. */
  footer?: string;
  delay?: number;
  children: React.ReactNode;
}

// Sección: título, bloque agrupado con las filas
export function AwardSection({
  title,
  aside,
  footer,
  delay = 0,
  children,
}: AwardSectionProps) {
  const theme = useTheme();

  return (
    <Animated.View
      entering={FadeInDown.duration(350).delay(delay)}
      style={styles.section}
    >
      {title && (
        <View style={styles.sectionHeader}>
          <Text
            accessibilityRole="header"
            style={[
              styles.sectionTitle,
              { color: theme.colors.onSurfaceVariant },
            ]}
          >
            {title}
          </Text>
          {aside && (
            <Text
              style={[
                styles.sectionAside,
                { color: theme.colors.onSurfaceVariant },
              ]}
            >
              {aside}
            </Text>
          )}
        </View>
      )}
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

export function AwardRowSeparator({
  inset = ROW_SEPARATOR_INSET,
}: {
  inset?: number;
}) {
  const theme = useTheme();

  return (
    <View
      style={[
        styles.separator,
        {
          backgroundColor: theme.colors.outlineVariant,
          marginLeft: inset,
        },
      ]}
    />
  );
}

interface AwardRowProps {
  award: Award;
  onPress: (award: Award) => void;
}

// Fila de premio: su icono en una ficha ámbar, el nombre y el tipo y plazo en gris
export const AwardRow = React.memo<AwardRowProps>(({ award, onPress }) => {
  const theme = useTheme();
  const amber = useWidgetTone("amber");
  const meta = awardMeta(award);

  return (
    <Pressable
      onPress={() => onPress(award)}
      accessibilityRole="button"
      accessibilityLabel={`${award.name}. ${meta}`}
      style={({ pressed }) => [styles.row, { opacity: pressed ? 0.55 : 1 }]}
    >
      <SquircleView
        style={[styles.icon, { backgroundColor: `${amber.accent}1F` }]}
        cornerSmoothing={1}
      >
        {getIconComponent(
          (award.icon as IconName) || defaultAwardIcon,
          18,
          amber.text,
        )}
      </SquircleView>

      <View style={styles.rowText}>
        <Text
          style={[styles.rowTitle, { color: theme.colors.onSurface }]}
          numberOfLines={1}
        >
          {award.name}
        </Text>
        <Text
          style={[styles.rowSubtitle, { color: theme.colors.onSurfaceVariant }]}
          numberOfLines={1}
        >
          {meta}
        </Text>
      </View>

      <Ionicons
        name="chevron-forward"
        size={18}
        color={theme.colors.onSurfaceVariant}
      />
    </Pressable>
  );
});

AwardRow.displayName = "AwardRow";

interface AwardsEmptyProps {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  message: string;
  children?: React.ReactNode;
}

// Estado vacío: tarjeta neutra con el icono del widget de fondo, como en gastos
export function AwardsEmpty({
  icon,
  title,
  message,
  children,
}: AwardsEmptyProps) {
  const theme = useTheme();
  const amber = useWidgetTone("amber");

  return (
    <Animated.View
      entering={FadeInDown.duration(350).delay(80)}
      style={styles.section}
    >
      <SquircleView
        style={[
          styles.group,
          styles.empty,
          {
            backgroundColor: theme.colors.surface,
            borderColor: theme.colors.outlineVariant,
          },
        ]}
        cornerSmoothing={1}
      >
        <WidgetWatermark icon={icon} color={amber.accent} size={120} />
        <Text
          accessibilityRole="header"
          style={[styles.emptyTitle, { color: theme.colors.onSurface }]}
        >
          {title}
        </Text>
        <Text
          style={[
            styles.emptyMessage,
            { color: theme.colors.onSurfaceVariant },
          ]}
        >
          {message}
        </Text>
        {children && <View style={styles.emptyAction}>{children}</View>}
      </SquircleView>
    </Animated.View>
  );
}

// Esqueleto de carga: un bloque agrupado con filas vacías
export function AwardsSkeleton({ rows = 4 }: { rows?: number }) {
  const theme = useTheme();
  const fill = theme.dark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.05)";

  return (
    <View style={styles.section}>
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
        {Array.from({ length: rows }).map((_, index) => (
          <React.Fragment key={index}>
            {index > 0 && <AwardRowSeparator />}
            <View style={styles.row}>
              <View style={[styles.icon, { backgroundColor: fill }]} />
              <View style={[styles.rowText, styles.skeletonText]}>
                <View
                  style={[styles.skeletonLine, { backgroundColor: fill }]}
                />
                <View
                  style={[
                    styles.skeletonLine,
                    styles.skeletonLineShort,
                    { backgroundColor: fill },
                  ]}
                />
              </View>
            </View>
          </React.Fragment>
        ))}
      </SquircleView>
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    marginTop: 24,
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    marginBottom: 8,
    marginHorizontal: 6,
    gap: 12,
  },
  sectionTitle: {
    fontFamily: "Archivo-SemiBold",
    fontSize: 14,
    letterSpacing: 0.2,
  },
  sectionAside: {
    fontFamily: "Archivo-Medium",
    fontSize: 14,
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
  separator: {
    height: StyleSheet.hairlineWidth,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 64,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  icon: {
    width: ICON_SIZE,
    height: ICON_SIZE,
    borderRadius: ICON_SIZE * 0.35,
    justifyContent: "center",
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

  empty: {
    padding: 20,
    paddingTop: 24,
    minHeight: 150,
  },
  emptyTitle: {
    fontFamily: "Archivo-Bold",
    fontSize: 18,
    lineHeight: 23,
    marginRight: 80,
  },
  emptyMessage: {
    fontFamily: "Archivo-Regular",
    fontSize: 15,
    lineHeight: 21,
    marginTop: 6,
    marginRight: 40,
  },
  emptyAction: {
    marginTop: 18,
  },

  skeletonText: {
    gap: 8,
  },
  skeletonLine: {
    height: 12,
    borderRadius: 6,
    width: "70%",
  },
  skeletonLineShort: {
    width: "40%",
  },
});
