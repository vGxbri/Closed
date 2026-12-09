/**
 * Piezas de Flashback
 * Bloques agrupados, filas, tarjeta de resumen y cuenta atrás de las fiestas flashback,
 * con los mismos márgenes y tipografía que los de premios y gastos.
 */

import { Ionicons } from "@expo/vector-icons";
import React, { useEffect, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import SquircleView from "react-native-fast-squircle";
import { Text, useTheme } from "react-native-paper";
import Animated, { FadeInDown } from "react-native-reanimated";

import { useWidgetTone, WidgetWatermark } from "@/components/widgets/visuals";
import { FlashbackPartyWithDetails } from "@/types/database";

const ICON_SIZE = 36;
// El separador nace tras el icono: margen de la fila + icono + hueco
const ROW_SEPARATOR_INSET = 16 + ICON_SIZE + 12;
// En las filas de datos el icono va suelto, como en los ajustes
export const INFO_SEPARATOR_INSET = 16 + 22 + 14;

const pad = (n: number) => String(n).padStart(2, "0");

export const plural = (count: number, one: string, many: string) =>
  `${count} ${count === 1 ? one : many}`;

export const formatPartyDate = (date: string) =>
  new Date(date).toLocaleDateString("es-ES", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });

export const formatPartyDateTime = (date: string) =>
  new Date(date).toLocaleString("es-ES", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });

/** Milisegundos que faltan para una fecha, actualizados cada segundo. */
export function useCountdown(target: string | null): number {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!target) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [target]);

  return target ? Math.max(0, new Date(target).getTime() - now) : 0;
}

/** Cuenta atrás corta: días y horas, horas y minutos, o minutos y segundos. */
export function formatCountdown(ms: number): string {
  const d = Math.floor(ms / 86400000);
  const h = Math.floor((ms % 86400000) / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  const s = Math.floor((ms % 60000) / 1000);

  if (d > 0) return `${d} d ${h} h`;
  if (h > 0) return `${h} h ${pad(m)} min`;
  return `${m}:${pad(s)}`;
}

interface SummaryProps {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value: string;
  detail?: string;
  /** Destaca la etiqueta y el icono de fondo, para lo que está en marcha. */
  emphasized?: boolean;
  /** Valor largo, como un nombre, en un tamaño menor que una cifra. */
  isName?: boolean;
}

// Tarjeta de resumen, como la de premios y gastos
export function FlashbackSummary({
  icon,
  label,
  value,
  detail,
  emphasized = false,
  isName = false,
}: SummaryProps) {
  const theme = useTheme();
  const purple = useWidgetTone("purple");

  return (
    <View
      accessible
      accessibilityLabel={[label, value, detail].filter(Boolean).join(". ")}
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
          icon={icon}
          color={purple.accent}
          emphasized={emphasized}
          size={132}
          wide
        />
        <Text
          style={[
            styles.summaryLabel,
            {
              color: emphasized ? purple.text : theme.colors.onSurfaceVariant,
            },
          ]}
        >
          {label}
        </Text>
        <Text
          style={[
            isName ? styles.summaryName : styles.summaryValue,
            { color: theme.colors.onSurface },
          ]}
          numberOfLines={2}
        >
          {value}
        </Text>
        {detail ? (
          <Text
            style={[
              styles.summaryDetail,
              { color: theme.colors.onSurfaceVariant },
            ]}
          >
            {detail}
          </Text>
        ) : null}
      </SquircleView>
    </View>
  );
}

interface SectionProps {
  title?: string;
  aside?: string;
  footer?: string;
  delay?: number;
  children: React.ReactNode;
}

// Sección: título, bloque agrupado con las filas y pie
export function FlashbackSection({
  title,
  aside,
  footer,
  delay = 0,
  children,
}: SectionProps) {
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

export function FlashbackRowSeparator({
  inset = ROW_SEPARATOR_INSET,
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

interface InfoRowProps {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value: string;
}

// Fila de dato: icono suelto, etiqueta y valor en gris a la derecha
export function FlashbackInfoRow({ icon, label, value }: InfoRowProps) {
  const theme = useTheme();

  return (
    <View
      style={styles.infoRow}
      accessible
      accessibilityLabel={`${label}: ${value}`}
    >
      <Ionicons name={icon} size={22} color={theme.colors.onSurfaceVariant} />
      <Text style={[styles.infoLabel, { color: theme.colors.onSurface }]}>
        {label}
      </Text>
      <Text
        style={[styles.infoValue, { color: theme.colors.onSurfaceVariant }]}
        numberOfLines={1}
      >
        {value}
      </Text>
    </View>
  );
}

interface FeatureRowProps {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  description: string;
}

// Fila de explicación: ficha morada con el icono, título y una línea en gris
export function FlashbackFeatureRow({
  icon,
  title,
  description,
}: FeatureRowProps) {
  const theme = useTheme();
  const purple = useWidgetTone("purple");

  return (
    <View style={styles.row} accessible>
      <SquircleView
        style={[styles.icon, { backgroundColor: `${purple.accent}1F` }]}
        cornerSmoothing={1}
      >
        <Ionicons name={icon} size={18} color={purple.text} />
      </SquircleView>
      <View style={styles.rowText}>
        <Text style={[styles.rowTitle, { color: theme.colors.onSurface }]}>
          {title}
        </Text>
        <Text
          style={[styles.rowSubtitle, { color: theme.colors.onSurfaceVariant }]}
        >
          {description}
        </Text>
      </View>
    </View>
  );
}

interface PartyRowProps {
  party: FlashbackPartyWithDetails;
  onPress: (party: FlashbackPartyWithDetails) => void;
  /** Marca la fiesta que se está viendo en lugar de la flecha. */
  selected?: boolean;
}

// Fila de fiesta revelada: ficha morada, nombre, fecha y fotos
export function FlashbackPartyRow({
  party,
  onPress,
  selected = false,
}: PartyRowProps) {
  const theme = useTheme();
  const purple = useWidgetTone("purple");
  const meta = `${formatPartyDate(party.starts_at)} · ${plural(
    party.photos_count,
    "foto",
    "fotos",
  )}`;

  return (
    <Pressable
      onPress={() => onPress(party)}
      accessibilityRole="button"
      accessibilityLabel={`${party.name}. ${meta}`}
      accessibilityState={{ selected }}
      style={({ pressed }) => [styles.row, { opacity: pressed ? 0.55 : 1 }]}
    >
      <SquircleView
        style={[styles.icon, { backgroundColor: `${purple.accent}1F` }]}
        cornerSmoothing={1}
      >
        <Ionicons name="images-outline" size={18} color={purple.text} />
      </SquircleView>
      <View style={styles.rowText}>
        <Text
          style={[styles.rowTitle, { color: theme.colors.onSurface }]}
          numberOfLines={1}
        >
          {party.name}
        </Text>
        <Text
          style={[styles.rowSubtitle, { color: theme.colors.onSurfaceVariant }]}
          numberOfLines={1}
        >
          {meta}
        </Text>
      </View>
      {selected ? (
        <Ionicons name="checkmark" size={22} color={theme.colors.primary} />
      ) : (
        <Ionicons
          name="chevron-forward"
          size={18}
          color={theme.colors.onSurfaceVariant}
        />
      )}
    </Pressable>
  );
}

interface EmptyProps {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  message: string;
  children?: React.ReactNode;
}

// Estado vacío: tarjeta neutra con el icono del widget de fondo
export function FlashbackEmpty({ icon, title, message, children }: EmptyProps) {
  const theme = useTheme();
  const purple = useWidgetTone("purple");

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
        <WidgetWatermark icon={icon} color={purple.accent} size={120} />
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

// Esqueleto de carga: hueco del resumen y un bloque con filas vacías
export function FlashbackSkeleton({ rows = 3 }: { rows?: number }) {
  const theme = useTheme();
  const fill = theme.dark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.05)";

  return (
    <View>
      <SquircleView
        style={[styles.skeletonSummary, { backgroundColor: fill }]}
        cornerSmoothing={1}
      />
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
              {index > 0 && <FlashbackRowSeparator />}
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
    </View>
  );
}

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
    marginRight: 90,
  },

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

  infoRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    minHeight: 52,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  infoLabel: {
    flex: 1,
    fontFamily: "Archivo-SemiBold",
    fontSize: 16,
  },
  infoValue: {
    fontFamily: "Archivo-Regular",
    fontSize: 15,
    flexShrink: 1,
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

  skeletonSummary: {
    height: 116,
    borderRadius: 24,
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
