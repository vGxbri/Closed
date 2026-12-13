/**
 * Piezas del Bloc
 * Fila de nota para la lista agrupada, con su ficha rosa, fecha, vista previa y progreso de
 * las listas, y las utilidades para resumir el contenido de una nota.
 */

import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import SquircleView from "react-native-fast-squircle";
import { Text, useTheme } from "react-native-paper";

import { LIST_ICON_SIZE } from "@/components/ui/ListSection";
import { useWidgetTone } from "@/components/widgets/visuals";
import { Note, NoteBlock } from "@/types/database";
import { formatDate } from "@/lib/format";
import { t } from "@/lib/i18n";

/** «Ahora», «Hace 5 min», «Hace 3 h», «Ayer», «Hace 4 días» o la fecha corta. */
export function formatNoteDate(dateStr: string): string {
  const date = new Date(dateStr);
  const mins = Math.floor((Date.now() - date.getTime()) / 60000);
  if (mins < 1) return t("dates.now");
  if (mins < 60) return t("dates.minutesAgo", { count: mins });
  const hours = Math.floor(mins / 60);
  if (hours < 24) return t("dates.hoursAgo", { count: hours });
  const days = Math.floor(hours / 24);
  if (days === 1) return t("dates.yesterday");
  if (days < 7) return t("dates.daysAgo", { count: days });
  return formatDate(date, {
    day: "numeric",
    month: "short",
    ...(date.getFullYear() !== new Date().getFullYear()
      ? { year: "numeric" as const }
      : {}),
  });
}

/** Primera línea con texto de la nota, o el primer elemento de una lista. */
export function getContentPreview(content: NoteBlock[]): string {
  for (const block of content ?? []) {
    if (block.type === "text" || block.type === "heading") {
      if (block.value.trim()) return block.value.trim().replace(/\s+/g, " ");
    }
    if (block.type === "checklist" && block.items && block.items.length > 0) {
      return block.items[0].text;
    }
  }
  return t("bloc.row.noContent");
}

/** Elementos marcados de todas las listas de la nota, o null si no tiene listas. */
export function getChecklistProgress(
  content: NoteBlock[],
): { total: number; checked: number } | null {
  let total = 0;
  let checked = 0;
  for (const block of content ?? []) {
    if (block.type === "checklist" && block.items) {
      total += block.items.length;
      checked += block.items.filter((i) => i.checked).length;
    }
  }
  return total > 0 ? { total, checked } : null;
}

interface NoteRowProps {
  note: Note;
  onPress: (note: Note) => void;
  onLongPress: (note: Note) => void;
}

// Fila de nota: ficha rosa, título y, debajo, cuándo se editó y cómo empieza
export const NoteRow = React.memo<NoteRowProps>(
  ({ note, onPress, onLongPress }) => {
    const theme = useTheme();
    const pink = useWidgetTone("pink");
    const progress = getChecklistProgress(note.content);
    const preview = getContentPreview(note.content);
    const date = formatNoteDate(note.updated_at);
    const title = note.title.trim() || t("common.untitled");
    const progressLabel = progress
      ? t("bloc.row.progressDone", {
          checked: progress.checked,
          total: progress.total,
        })
      : "";

    return (
      <Pressable
        onPress={() => onPress(note)}
        onLongPress={() => onLongPress(note)}
        delayLongPress={400}
        accessibilityRole="button"
        accessibilityLabel={[
          note.is_pinned ? t("bloc.row.pinnedLabel", { title }) : title,
          date,
          preview,
          progressLabel,
        ]
          .filter(Boolean)
          .join(". ")}
        accessibilityHint={t("bloc.row.hint")}
        accessibilityActions={[
          { name: "longpress", label: t("common.moreOptions") },
        ]}
        onAccessibilityAction={(event) => {
          if (event.nativeEvent.actionName === "longpress") onLongPress(note);
        }}
        style={({ pressed }) => [styles.row, { opacity: pressed ? 0.55 : 1 }]}
      >
        <SquircleView
          style={[styles.chip, { backgroundColor: `${pink.accent}1F` }]}
          cornerSmoothing={1}
        >
          <Ionicons
            name={progress ? "checkbox-outline" : "document-text-outline"}
            size={18}
            color={pink.text}
          />
        </SquircleView>

        <View style={styles.rowText}>
          <Text
            style={[styles.rowTitle, { color: theme.colors.onSurface }]}
            numberOfLines={1}
          >
            {title}
          </Text>
          <Text
            style={[
              styles.rowSubtitle,
              { color: theme.colors.onSurfaceVariant },
            ]}
            numberOfLines={1}
          >
            <Text style={styles.rowDate}>{date}</Text>
            {"  "}
            {preview}
          </Text>
        </View>

        {progress && (
          <Text
            style={[
              styles.progress,
              {
                color:
                  progress.checked === progress.total
                    ? theme.colors.primary
                    : theme.colors.onSurfaceVariant,
              },
            ]}
          >
            {progress.checked}/{progress.total}
          </Text>
        )}
      </Pressable>
    );
  },
);

NoteRow.displayName = "NoteRow";

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 64,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  chip: {
    width: LIST_ICON_SIZE,
    height: LIST_ICON_SIZE,
    borderRadius: LIST_ICON_SIZE * 0.35,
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
  rowDate: {
    fontFamily: "Archivo-Medium",
  },
  progress: {
    fontFamily: "Archivo-SemiBold",
    fontSize: 14,
    fontVariant: ["tabular-nums"],
  },
});
