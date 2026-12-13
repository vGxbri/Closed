/**
 * Textos de la app por idioma
 * es.json es el de referencia: en.json tiene que tener las mismas claves (tsc avisa
 * si falta alguna). Plurales con los sufijos de i18next `_one` y `_other`, que se
 * piden con `t("clave", { count })`. Las etiquetas como <terms> marcan enlaces
 * dentro de una frase (componente Trans).
 */
import en from "./en.json";
import es from "./es.json";

type DeepString<T> = {
  [K in keyof T]: T[K] extends string ? string : DeepString<T[K]>;
};

/** Forma que tienen que cumplir todos los idiomas. */
export type Translation = DeepString<typeof es>;

// Comprobación en tiempo de compilación: falla si en.json no tiene todas las claves
const english: Translation = en;

export const resources = {
  es: { translation: es },
  en: { translation: english },
};
