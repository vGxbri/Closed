/**
 * Piezas del Bloc
 * Fila de nota para la lista agrupada, con fecha, vista previa y progreso de las listas, que se
 * desliza para fijarla o eliminarla, y las utilidades para agrupar y resumir notas.
 */

import { Ionicons } from "@expo/vector-icons";
import React, { useRef } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import ReanimatedSwipeable, {
  SwipeableMethods,
} from "react-native-gesture-handler/ReanimatedSwipeable";
import { Text, useTheme } from "react-native-paper";

import { Note, NoteBlock } from "@/types/database";
import {
  capitalize,
  daysAgo,
  formatDate,
  formatMonthName,
  formatTime,
  formatWeekday,
} from "@/lib/format";
import { t } from "@/lib/i18n";
import { IMAGE_CHAR, withoutImages } from "@/lib/richText";

/** Fecha de la fila: la hora si es de hoy o de ayer, el día de la semana o la fecha corta. */
export function formatNoteDate(dateStr: string): string {
  const date = new Date(dateStr);
  const days = daysAgo(date);
  if (days <= 1) return formatTime(date);
  if (days < 7) return capitalize(formatWeekday(date));
  return formatDate(date, {
    day: "numeric",
    month: "short",
    ...(date.getFullYear() !== new Date().getFullYear()
      ? { year: "numeric" as const }
      : {}),
  });
}

export interface NoteSection {
  key: string;
  title: string;
  notes: Note[];
}

/** Agrupa por fecha de edición como Notas: hoy, ayer, 7 y 30 días, meses de este año y años. */
export function groupNotesByDate(notes: Note[]): NoteSection[] {
  const thisYear = new Date().getFullYear();
  const sections: NoteSection[] = [];

  for (const note of notes) {
    const date = new Date(note.updated_at);
    const days = daysAgo(date);
    const year = date.getFullYear();
    let title: string;
    if (days <= 0) title = t("dates.today");
    else if (days === 1) title = t("dates.yesterday");
    else if (days <= 7) title = t("bloc.sections.last7");
    else if (days <= 30) title = t("bloc.sections.last30");
    else if (year === thisYear) title = formatMonthName(date.getMonth());
    else title = String(year);

    const section = sections.find((s) => s.title === title);
    if (section) section.notes.push(note);
    else sections.push({ key: title, title, notes: [note] });
  }
  return sections;
}

/** Primera línea con texto de la nota, o el primer elemento de una lista. */
export function getContentPreview(content: NoteBlock[]): string {
  const texts = (content ?? []).flatMap((block) =>
    block.type === "checklist"
      ? (block.items ?? []).map((item) => item.text)
      : [block.value],
  );
  for (const text of texts) {
    const clean = withoutImages(text).trim().replace(/\s+/g, " ");
    if (clean) return clean;
  }
  return texts.some((text) => text.includes(IMAGE_CHAR))
    ? t("bloc.row.onlyImages")
    : t("bloc.row.noContent");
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

interface SwipeActionProps {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  color: string;
  iconColor: string;
  onPress: () => void;
}

function SwipeAction({
  icon,
  label,
  color,
  iconColor,
  onPress,
}: SwipeActionProps) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={[styles.swipeAction, { backgroundColor: color }]}
    >
      <Ionicons name={icon} size={22} color={iconColor} />
    </Pressable>
  );
}

interface NoteRowProps {
  note: Note;
  canDelete: boolean;
  onPress: (note: Note) => void;
  onLongPress: (note: Note) => void;
  onTogglePin: (note: Note) => void;
  onDelete: (note: Note) => void;
  /** Avisa de la fila que se abre al deslizar, para cerrar la anterior. */
  onSwipeOpen: (row: SwipeableMethods | null) => void;
}

// Fila de nota: título y, debajo, cuándo se editó y cómo empieza. Se desliza a la derecha para
// fijar y a la izquierda para eliminar.
export const NoteRow = React.memo<NoteRowProps>(
  ({
    note,
    canDelete,
    onPress,
    onLongPress,
    onTogglePin,
    onDelete,
    onSwipeOpen,
  }) => {
    const theme = useTheme();
    const swipeRef = useRef<SwipeableMethods>(null);
    const pinLabel = note.is_pinned ? t("bloc.unpin") : t("bloc.pin");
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

    const row = (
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
          { name: "pin", label: pinLabel },
          ...(canDelete ? [{ name: "delete", label: t("bloc.delete") }] : []),
          { name: "longpress", label: t("common.moreOptions") },
        ]}
        onAccessibilityAction={(event) => {
          const { actionName } = event.nativeEvent;
          if (actionName === "pin") onTogglePin(note);
          if (actionName === "delete") onDelete(note);
          if (actionName === "longpress") onLongPress(note);
        }}
        style={({ pressed }) => [styles.row, { opacity: pressed ? 0.55 : 1 }]}
      >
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

    return (
      <ReanimatedSwipeable
        ref={swipeRef}
        friction={1.5}
        overshootLeft={false}
        overshootRight={false}
        // Margen para no confundir el desplazamiento vertical con deslizar la fila
        dragOffsetFromLeftEdge={20}
        dragOffsetFromRightEdge={20}
        onSwipeableWillOpen={() => onSwipeOpen(swipeRef.current)}
        renderLeftActions={() => (
          <SwipeAction
            icon={note.is_pinned ? "pin-outline" : "pin"}
            label={pinLabel}
            color={theme.colors.primary}
            iconColor={theme.colors.onPrimary}
            onPress={() => {
              swipeRef.current?.close();
              onTogglePin(note);
            }}
          />
        )}
        renderRightActions={
          canDelete
            ? () => (
                <SwipeAction
                  icon="trash"
                  label={t("bloc.delete")}
                  color={theme.colors.error}
                  iconColor={theme.colors.onError}
                  onPress={() => {
                    swipeRef.current?.close();
                    onDelete(note);
                  }}
                />
              )
            : undefined
        }
      >
        {/* Fondo opaco: las acciones están justo detrás de la fila */}
        <View style={{ backgroundColor: theme.colors.surface }}>{row}</View>
      </ReanimatedSwipeable>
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
  swipeAction: {
    width: 76,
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
