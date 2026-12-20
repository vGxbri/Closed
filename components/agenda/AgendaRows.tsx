/**
 * Piezas de la Agenda
 * Filas de evento, de dato y de participante para la agenda del grupo, sobre los bloques
 * agrupados compartidos, y las respuestas a un evento con su color y su texto.
 */

import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import SquircleView from "react-native-fast-squircle";
import { Text, useTheme } from "react-native-paper";

import { LIST_ICON_SIZE } from "@/components/ui/ListSection";
import { getAvatarSeed, UserAvatar } from "@/components/ui/UserAvatar";
import { useWidgetTone } from "@/components/widgets/visuals";
import { getEventScheduleCompact } from "@/lib/eventSchedule";
import { capitalize, formatDate } from "@/lib/format";
import { t } from "@/lib/i18n";
import {
  CalendarEventWithDetails,
  EventParticipantWithProfile,
  RsvpStatus,
} from "@/types/database";

const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate();

/** «Hoy», «Mañana», «Ayer» o «Viernes 12 de diciembre» (con el año si no es el actual). */
export function formatDayTitle(date: Date): string {
  const today = new Date();
  const offset = (days: number) => {
    const d = new Date(today);
    d.setDate(today.getDate() + days);
    return d;
  };

  if (sameDay(date, today)) return t("dates.today");
  if (sameDay(date, offset(1))) return t("dates.tomorrow");
  if (sameDay(date, offset(-1))) return t("dates.yesterday");

  return capitalize(
    formatDate(date, {
      weekday: "long",
      day: "numeric",
      month: "long",
      ...(date.getFullYear() !== today.getFullYear()
        ? { year: "numeric" as const }
        : {}),
    }),
  );
}

/** Evento que solo informa: no tiene participantes, así que nadie tiene que responder. */
export const isInformativeEvent = (
  event: Pick<CalendarEventWithDetails, "participants">,
) => event.participants.length === 0;

/** Nombre del día para lectores de pantalla: «lunes 5 de diciembre». */
export function formatDayForReader(date: Date): string {
  return formatDate(date, { weekday: "long", day: "numeric", month: "long" });
}

/** Respuestas que se pueden dar a un evento, en el orden de los botones. */
export const RSVP_CHOICES: RsvpStatus[] = ["accepted", "maybe", "declined"];

interface RsvpStyle {
  /** Botón de la propia respuesta. */
  label: string;
  /** Estado de otra persona en la lista de participantes. */
  status: string;
  icon: keyof typeof Ionicons.glyphMap;
  color: string;
}

/** Texto, icono y color de cada respuesta, con los tonos de la app. */
export function useRsvpStyles(): Record<RsvpStatus, RsvpStyle> {
  const theme = useTheme();
  const green = useWidgetTone("green");
  const amber = useWidgetTone("amber");

  return {
    accepted: {
      label: t("agenda.rsvp.accepted"),
      status: t("agenda.rsvp.acceptedStatus"),
      icon: "checkmark-circle",
      color: green.text,
    },
    maybe: {
      label: t("agenda.rsvp.maybe"),
      status: t("agenda.rsvp.maybe"),
      icon: "help-circle",
      color: amber.text,
    },
    declined: {
      label: t("agenda.rsvp.declined"),
      status: t("agenda.rsvp.declinedStatus"),
      icon: "close-circle",
      color: theme.colors.error,
    },
    pending: {
      label: t("agenda.rsvp.pending"),
      status: t("agenda.rsvp.pending"),
      icon: "ellipse-outline",
      color: theme.colors.onSurfaceVariant,
    },
  };
}

const RSVP_ORDER: Record<RsvpStatus, number> = {
  accepted: 0,
  maybe: 1,
  pending: 2,
  declined: 3,
};

/** Primero quien va, después quizás, sin responder y quien no va; dentro, por nombre. */
export function sortParticipants(
  participants: EventParticipantWithProfile[],
): EventParticipantWithProfile[] {
  return [...participants].sort(
    (a, b) =>
      RSVP_ORDER[a.status] - RSVP_ORDER[b.status] ||
      (a.user?.display_name ?? "").localeCompare(b.user?.display_name ?? ""),
  );
}

interface EventChipProps {
  color: string;
  icon?: keyof typeof Ionicons.glyphMap;
  size?: number;
}

/** Ficha tintada con el color del evento. */
export function EventChip({
  color,
  icon = "calendar",
  size = LIST_ICON_SIZE,
}: EventChipProps) {
  return (
    <SquircleView
      style={[
        styles.chip,
        {
          width: size,
          height: size,
          borderRadius: size * 0.35,
          backgroundColor: `${color}1F`,
        },
      ]}
      cornerSmoothing={1}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Ionicons name={icon} size={size / 2} color={color} />
    </SquircleView>
  );
}

interface EventRowProps {
  event: CalendarEventWithDetails;
  onPress: (event: CalendarEventWithDetails) => void;
}

// Fila de evento: ficha con su color, título y, debajo, hora, lugar y cuántos van
export const EventRow = React.memo<EventRowProps>(({ event, onPress }) => {
  const theme = useTheme();

  const going = event.participants.filter(
    (p) => p.status === "accepted",
  ).length;
  const meta = [
    getEventScheduleCompact(event),
    event.location,
    isInformativeEvent(event)
      ? t("agenda.informative")
      : t("agenda.goingCount", { count: going }),
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <Pressable
      onPress={() => onPress(event)}
      accessibilityRole="button"
      accessibilityLabel={`${event.title}. ${meta}`}
      accessibilityHint={t("agenda.openEvent")}
      style={({ pressed }) => [styles.row, { opacity: pressed ? 0.55 : 1 }]}
    >
      <EventChip color={event.color} />
      <View style={styles.rowText}>
        <Text
          style={[styles.rowTitle, { color: theme.colors.onSurface }]}
          numberOfLines={1}
        >
          {event.title}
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

EventRow.displayName = "EventRow";

interface InfoRowProps {
  icon: keyof typeof Ionicons.glyphMap;
  text: string;
  /** Línea gris bajo el texto. */
  detail?: string;
  /** Lo que se lee antes del texto, como «Lugar». */
  label: string;
}

// Fila de dato: icono suelto y el texto completo, que puede ocupar varias líneas
export function AgendaInfoRow({ icon, text, detail, label }: InfoRowProps) {
  const theme = useTheme();

  return (
    <View
      style={styles.infoRow}
      accessible
      accessibilityLabel={`${label}: ${text}${detail ? `. ${detail}` : ""}`}
    >
      <Ionicons name={icon} size={22} color={theme.colors.onSurfaceVariant} />
      <View style={styles.rowText}>
        <Text style={[styles.infoText, { color: theme.colors.onSurface }]}>
          {text}
        </Text>
        {detail && (
          <Text
            style={[
              styles.rowSubtitle,
              { color: theme.colors.onSurfaceVariant },
            ]}
          >
            {detail}
          </Text>
        )}
      </View>
    </View>
  );
}

interface ParticipantRowProps {
  participant: EventParticipantWithProfile;
  groupId: string;
  isMe: boolean;
  rsvp: RsvpStyle;
}

// Participante: avatar, nombre y su respuesta en gris, con un icono de color
export const ParticipantRow = React.memo<ParticipantRowProps>(
  ({ participant, groupId, isMe, rsvp }) => {
    const theme = useTheme();
    const name = participant.user?.display_name || t("common.someone");

    return (
      <View
        style={styles.row}
        accessible
        accessibilityLabel={`${name}${isMe ? ` ${t("common.youParenthesis")}` : ""}: ${rsvp.status}`}
      >
        <UserAvatar
          uri={participant.user?.avatar_url ?? null}
          name={name}
          seed={getAvatarSeed(participant.user_id, groupId)}
          size={LIST_ICON_SIZE}
        />
        <Text
          style={[
            styles.rowTitle,
            styles.rowText,
            { color: theme.colors.onSurface },
          ]}
          numberOfLines={1}
        >
          {name}
          {isMe ? ` ${t("common.youParenthesis")}` : ""}
        </Text>
        <View style={styles.status}>
          <Ionicons name={rsvp.icon} size={16} color={rsvp.color} />
          <Text
            style={[
              styles.statusText,
              { color: theme.colors.onSurfaceVariant },
            ]}
          >
            {rsvp.status}
          </Text>
        </View>
      </View>
    );
  },
);

ParticipantRow.displayName = "ParticipantRow";

const styles = StyleSheet.create({
  chip: {
    justifyContent: "center",
    alignItems: "center",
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
  infoRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    minHeight: 52,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  infoText: {
    fontFamily: "Archivo-Medium",
    fontSize: 16,
    lineHeight: 21,
  },
  status: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  statusText: {
    fontFamily: "Archivo-Regular",
    fontSize: 14,
  },
});
