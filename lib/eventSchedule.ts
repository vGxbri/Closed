/**
 * Formato de agenda de eventos
 * Etiquetas de fecha y hora del calendario grupal, en el idioma de la app.
 */

import { capitalize, formatDate, formatTime } from "@/lib/format";
import { t } from "@/lib/i18n";
import { CalendarEvent } from "@/types/database";

export type EventScheduleInput = Pick<
  CalendarEvent,
  "starts_at" | "ends_at" | "is_all_day"
>;

export interface EventScheduleDisplay {
  dateLabel: string;
  timeLabel: string;
  isMultiDay: boolean;
}

function toLocalDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

// "Lunes, 5 de diciembre de 2026"
function formatSingleDate(d: Date): string {
  return capitalize(
    formatDate(d, {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    }),
  );
}

function formatDateRange(start: Date, end: Date): string {
  const startDay = toLocalDay(start);
  const endDay = toLocalDay(end);
  const sameYear = startDay.getFullYear() === endDay.getFullYear();
  const sameMonth = sameYear && startDay.getMonth() === endDay.getMonth();

  if (sameMonth) {
    return t("dates.range", {
      start: formatDate(startDay, { weekday: "long", day: "numeric" }),
      end: formatDate(endDay, {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
      }),
    });
  }
  if (sameYear) {
    return t("dates.range", {
      start: formatDate(startDay, { day: "numeric", month: "long" }),
      end: formatDate(endDay, {
        day: "numeric",
        month: "long",
        year: "numeric",
      }),
    });
  }
  return t("dates.range", {
    start: formatSingleDate(startDay),
    end: formatSingleDate(endDay),
  });
}

export function getEventDaySpan(event: EventScheduleInput): {
  start: Date;
  end: Date;
  isMultiDay: boolean;
  dayCount: number;
} {
  const start = new Date(event.starts_at);
  const end = event.ends_at ? new Date(event.ends_at) : start;
  const startDay = toLocalDay(start);
  const endDay = toLocalDay(end);
  const isMultiDay = endDay.getTime() > startDay.getTime();
  const dayCount = isMultiDay
    ? Math.round((endDay.getTime() - startDay.getTime()) / 86400000) + 1
    : 1;

  return { start, end, isMultiDay, dayCount };
}

export function getEventScheduleDisplay(
  event: EventScheduleInput,
): EventScheduleDisplay {
  const { start, end, isMultiDay, dayCount } = getEventDaySpan(event);

  if (event.is_all_day) {
    return {
      dateLabel: isMultiDay
        ? formatDateRange(start, end)
        : formatSingleDate(start),
      timeLabel: isMultiDay
        ? `${t("dates.allDay")} · ${t("dates.dayCount", { count: dayCount })}`
        : t("dates.allDay"),
      isMultiDay,
    };
  }

  if (isMultiDay) {
    const startTime = formatTime(start);
    const endTime = formatTime(end);
    return {
      dateLabel: formatDateRange(start, end),
      timeLabel: `${startTime} → ${endTime} · ${t("dates.dayCount", { count: dayCount })}`,
      isMultiDay,
    };
  }

  const startTime = formatTime(start);
  let timeLabel = startTime;
  if (event.ends_at) {
    const endTime = formatTime(end);
    if (endTime !== startTime) {
      timeLabel = `${startTime} - ${endTime}`;
    }
  }

  return {
    dateLabel: formatSingleDate(start),
    timeLabel,
    isMultiDay: false,
  };
}

export function getEventScheduleCompact(event: EventScheduleInput): string {
  const display = getEventScheduleDisplay(event);
  if (display.isMultiDay) {
    return display.timeLabel;
  }
  return display.timeLabel;
}
