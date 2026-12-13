/**
 * Idiomas de la app
 * Elige el idioma según el móvil (español o inglés; inglés si el móvil está en
 * otro) y da el locale con el que se formatean fechas, horas y cantidades.
 * En iOS el idioma se cambia también solo para Closed en Ajustes > Closed > Idioma.
 */
import "@/lib/intlPolyfills";

import { getCalendars, getLocales } from "expo-localization";
import { createInstance } from "i18next";
import { initReactI18next } from "react-i18next";

import { resources } from "@/locales";

export const SUPPORTED_LANGUAGES = ["es", "en"] as const;
export type AppLanguage = (typeof SUPPORTED_LANGUAGES)[number];

const FALLBACK_LANGUAGE: AppLanguage = "en";

// Locale de formato cuando el del móvil es de otro idioma (un móvil en alemán ve la app en inglés)
const DEFAULT_FORMAT_LOCALE: Record<AppLanguage, string> = {
  es: "es-ES",
  en: "en-US",
};

const isSupported = (code: string | null | undefined): code is AppLanguage =>
  !!code && (SUPPORTED_LANGUAGES as readonly string[]).includes(code);

// El primer idioma preferido que la app tenga; si no hay ninguno, inglés
function detectLanguage(): { language: AppLanguage; formatLocale: string } {
  const locales = getLocales();
  for (const locale of locales) {
    if (isSupported(locale.languageCode)) {
      return {
        language: locale.languageCode,
        formatLocale: locale.languageTag,
      };
    }
  }
  return {
    language: FALLBACK_LANGUAGE,
    formatLocale: DEFAULT_FORMAT_LOCALE[FALLBACK_LANGUAGE],
  };
}

const i18n = createInstance();

let formatLocale = DEFAULT_FORMAT_LOCALE[FALLBACK_LANGUAGE];

/** Locale BCP 47 para `Intl` y `toLocale*String`, del mismo idioma que los textos. */
export const getFormatLocale = () => formatLocale;

/** Si el móvil usa reloj de 24 horas. Se respeta aunque la app salga en inglés. */
export const uses24HourClock = () => getCalendars()[0]?.uses24hourClock ?? true;

/** Vuelve a leer el idioma del móvil (Android lo cambia sin reiniciar la app). */
export function syncLanguageWithDevice() {
  const detected = detectLanguage();
  formatLocale = detected.formatLocale;
  if (i18n.language !== detected.language) {
    void i18n.changeLanguage(detected.language);
  }
}

const initial = detectLanguage();
formatLocale = initial.formatLocale;

void i18n.use(initReactI18next).init({
  resources,
  lng: initial.language,
  fallbackLng: FALLBACK_LANGUAGE,
  supportedLngs: SUPPORTED_LANGUAGES,
  interpolation: {
    // React ya escapa el texto
    escapeValue: false,
  },
  returnNull: false,
});

/**
 * Traduce fuera de componentes y hooks. Se llama al pintar, no al cargar el módulo:
 * una constante con `t()` arriba del archivo no cambiaría con el idioma.
 */
export const t = i18n.t.bind(i18n) as unknown as typeof i18n.t;

export default i18n;
