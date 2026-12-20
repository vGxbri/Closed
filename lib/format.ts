/**
 * Formato de fechas, horas y dinero
 * Todo sigue el idioma de la app (lib/i18n) y la preferencia de 12/24 horas del móvil.
 */
import { getFormatLocale, t, uses24HourClock } from "@/lib/i18n";

type DateInput = Date | string | number;

const toDate = (value: DateInput) =>
  value instanceof Date ? value : new Date(value);

// Si lleva hora, respeta el reloj del móvil aunque el idioma sea otro
const withClock = (
  options: Intl.DateTimeFormatOptions,
): Intl.DateTimeFormatOptions =>
  options.hour !== undefined && options.hour12 === undefined
    ? { ...options, hour12: !uses24HourClock() }
    : options;

/** Fecha y hora con las opciones de `Intl.DateTimeFormat`, en el idioma de la app. */
export const formatDate = (
  value: DateInput,
  options: Intl.DateTimeFormatOptions,
) => toDate(value).toLocaleString(getFormatLocale(), withClock(options));

/** Hora corta: "20:40" o "8:40 PM" según el móvil. */
export const formatTime = (value: DateInput) =>
  formatDate(value, { hour: "2-digit", minute: "2-digit" });

/** Primera letra en mayúscula ("lunes, 3 de marzo" → "Lunes, 3 de marzo"). */
export const capitalize = (text: string) =>
  text.charAt(0).toLocaleUpperCase(getFormatLocale()) + text.slice(1);

/** Nombre del día de la semana: "lunes" / "Monday". */
export const formatWeekday = (value: DateInput) =>
  formatDate(value, { weekday: "long" });

/** Mes abreviado sin punto final: "dic" / "Dec". */
export const formatMonthShort = (value: DateInput) =>
  formatDate(value, { month: "short" }).replace(/\.$/, "");

/** Nombre del mes con mayúscula: "Diciembre" / "December". */
export const formatMonthName = (month: number) =>
  capitalize(formatDate(new Date(2026, month, 1), { month: "long" }));

/** Iniciales de los días de lunes a domingo: L M X J V S D / M T W T F S S. */
export const weekdayInitials = () =>
  // 5 de enero de 2026 fue lunes
  Array.from({ length: 7 }, (_, i) =>
    formatDate(new Date(2026, 0, 5 + i), {
      weekday: "narrow",
    }).toLocaleUpperCase(getFormatLocale()),
  );

const startOfDay = (date: Date) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();

/** Días naturales entre la fecha y hoy (0 = hoy, 1 = ayer). */
export const daysAgo = (value: DateInput) =>
  Math.round((startOfDay(new Date()) - startOfDay(toDate(value))) / 86400000);

/** "Hoy", "Ayer" o null si es otro día. */
export const relativeDayLabel = (value: DateInput): string | null => {
  const days = daysAgo(value);
  if (days === 0) return t("dates.today");
  if (days === 1) return t("dates.yesterday");
  return null;
};

/** Tamaño de archivo con el separador decimal del idioma: "1,5 MB" / "1.5 MB". */
export const formatBytes = (bytes: number): string => {
  const number = (value: number, digits: number) =>
    new Intl.NumberFormat(getFormatLocale(), {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    }).format(value);
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${number(bytes / 1024, 0)} KB`;
  if (bytes < 1024 * 1024 * 1024)
    return `${number(bytes / (1024 * 1024), 1)} MB`;
  return `${number(bytes / (1024 * 1024 * 1024), 2)} GB`;
};

/** Porcentaje sin decimales a partir de una parte de 1: "43 %" / "43%". */
export const formatPercent = (fraction: number) =>
  new Intl.NumberFormat(getFormatLocale(), {
    style: "percent",
    maximumFractionDigits: 0,
  }).format(fraction);

// En iOS no se puede usar `formatToParts` de Intl.NumberFormat: Hermes no lo implementa
// y cierra la app sin lanzar un error. Se mira el texto ya formateado.

/** Separador decimal del idioma: "," en español, "." en inglés. */
export const decimalSeparator = () =>
  new Intl.NumberFormat(getFormatLocale(), {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })
    .format(1.5)
    .match(/[.,]/)?.[0] ?? ",";

/** Si el símbolo del euro va delante de la cantidad ("€12.50") o detrás ("12,50 €"). */
export const currencyBeforeAmount = () => !/^\d/.test(formatCents(100));

/** Céntimos a euros: "12,50 €" en español, "€12.50" en inglés. */
export const formatCents = (cents: number) =>
  new Intl.NumberFormat(getFormatLocale(), {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(cents / 100);
