/**
 * Listas agrupadas
 * Sección al estilo de iOS (título, bloque con filas y pie), separadores, tarjeta de estado
 * vacío con el icono del widget y esqueleto de carga. Mismos márgenes y tipografía que los
 * bloques de gastos, premios y flashback.
 */

import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { StyleSheet, View } from "react-native";
import SquircleView from "react-native-fast-squircle";
import { Text, useTheme } from "react-native-paper";
import Animated, { FadeInDown } from "react-native-reanimated";

import {
  useWidgetTone,
  WidgetTone,
  WidgetWatermark,
} from "@/components/widgets/visuals";

export const LIST_ICON_SIZE = 36;
// El separador nace tras el icono o el avatar: margen de la fila + icono + hueco
export const LIST_SEPARATOR_INSET = 16 + LIST_ICON_SIZE + 12;
// En las filas con icono suelto, como en Ajustes
export const LIST_INFO_SEPARATOR_INSET = 16 + 22 + 14;

interface ListSectionProps {
  title?: string;
  /** Dato a la derecha del título, como un recuento. */
  aside?: string;
  /** Botón a la derecha del título, en lugar del dato. */
  action?: React.ReactNode;
  /** Texto de ayuda bajo el bloque, como los pies de sección de iOS. */
  footer?: string;
  /** Pinta el pie en rojo y lo anuncia: es un error del formulario. */
  footerIsError?: boolean;
  delay?: number;
  children: React.ReactNode;
}

export function ListSection({
  title,
  aside,
  action,
  footer,
  footerIsError = false,
  delay = 0,
  children,
}: ListSectionProps) {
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
          {action}
          {!action && aside && (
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
          accessibilityLiveRegion={footerIsError ? "polite" : undefined}
          style={[
            styles.sectionFooter,
            {
              color: footerIsError
                ? theme.colors.error
                : theme.colors.onSurfaceVariant,
            },
          ]}
        >
          {footer}
        </Text>
      )}
    </Animated.View>
  );
}

export function ListSeparator({
  inset = LIST_SEPARATOR_INSET,
}: {
  inset?: number;
}) {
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

interface ListEmptyProps {
  icon: keyof typeof Ionicons.glyphMap;
  tone: WidgetTone;
  title: string;
  message: string;
  children?: React.ReactNode;
}

// Estado vacío: tarjeta neutra con el icono del widget de fondo, como en el inicio del grupo
export function ListEmpty({
  icon,
  tone,
  title,
  message,
  children,
}: ListEmptyProps) {
  const theme = useTheme();
  const palette = useWidgetTone(tone);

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
        <WidgetWatermark icon={icon} color={palette.accent} size={120} />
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
export function ListSkeleton({ rows = 3 }: { rows?: number }) {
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
            {index > 0 && <ListSeparator />}
            <View style={styles.skeletonRow}>
              <View style={[styles.skeletonIcon, { backgroundColor: fill }]} />
              <View style={styles.skeletonText}>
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
    flexShrink: 1,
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

  skeletonRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 64,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  skeletonIcon: {
    width: LIST_ICON_SIZE,
    height: LIST_ICON_SIZE,
    borderRadius: LIST_ICON_SIZE * 0.35,
  },
  skeletonText: {
    flex: 1,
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
