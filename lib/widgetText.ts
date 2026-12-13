/**
 * Nombre y descripción de los widgets en el idioma de la app
 * El catálogo de la base de datos guarda el nombre en español ("Archivo", "Agenda"…),
 * que es también lo que usa el código para reconocerlos: aquí solo se traduce lo que se ve.
 */
import { t } from "@/lib/i18n";

const WIDGET_KEYS = {
  Archivo: "archivo",
  Agenda: "agenda",
  Bloc: "bloc",
  Premios: "premios",
  Planes: "planes",
  Gastos: "gastos",
  Flashback: "flashback",
} as const;

type WidgetLike = { name: string; subtitle?: string | null };

const keyOf = (name: string) =>
  WIDGET_KEYS[name as keyof typeof WIDGET_KEYS] as
    (typeof WIDGET_KEYS)[keyof typeof WIDGET_KEYS] | undefined;

/** Nombre visible del widget ("Gastos" → "Expenses" en inglés). */
export function widgetName(widget: WidgetLike): string {
  const key = keyOf(widget.name);
  return key ? t(`widgets.${key}.name`) : widget.name;
}

/** Descripción corta del widget; los desconocidos usan la de la base de datos. */
export function widgetSubtitle(widget: WidgetLike): string {
  const key = keyOf(widget.name);
  return key ? t(`widgets.${key}.subtitle`) : (widget.subtitle ?? "");
}
