/**
 * Polyfill de Intl.PluralRules
 * i18next lo usa para elegir entre "1 foto" y "2 fotos". Hermes no siempre lo trae:
 * si falta, o no conoce el español o el inglés, se carga el de FormatJS.
 * Se importa antes de iniciar i18next (lib/i18n).
 */
import { shouldPolyfill } from "@formatjs/intl-pluralrules/should-polyfill.js";

if (shouldPolyfill("es") || shouldPolyfill("en")) {
  // Carga condicional: con import se cargaría siempre
  /* eslint-disable @typescript-eslint/no-require-imports */
  require("@formatjs/intl-pluralrules/polyfill-force.js");
  require("@formatjs/intl-pluralrules/locale-data/es.js");
  require("@formatjs/intl-pluralrules/locale-data/en.js");
  /* eslint-enable @typescript-eslint/no-require-imports */
}
