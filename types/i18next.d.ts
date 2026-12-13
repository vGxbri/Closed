/**
 * Tipos de i18next
 * Con esto `t("clave")` solo acepta claves que existen en locales/es.json.
 */
import "i18next";

import type es from "@/locales/es.json";

declare module "i18next" {
  interface CustomTypeOptions {
    defaultNS: "translation";
    resources: { translation: typeof es };
    returnNull: false;
  }
}
