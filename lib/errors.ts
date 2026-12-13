/**
 * Mensajes de error para el usuario
 * Los errores de Supabase llegan en inglés: se traducen por su código y, si no se
 * conoce, se muestra el mensaje de respaldo. Los errores propios de la app ya
 * llevan el texto traducido y se muestran tal cual.
 */
import { t } from "@/lib/i18n";
import es from "@/locales/es.json";

type AuthErrorCode = keyof typeof es.errors.auth;

const isAuthErrorCode = (code: unknown): code is AuthErrorCode =>
  typeof code === "string" && code in es.errors.auth;

const isNetworkError = (err: any) => {
  const text = `${err?.name ?? ""} ${err?.message ?? ""}`.toLowerCase();
  return (
    text.includes("network") ||
    text.includes("fetch") ||
    text.includes("retryablefetcherror")
  );
};

// Errores de Supabase (Auth, PostgREST, Storage): su texto es técnico y en inglés
const isSupabaseError = (err: any) =>
  !!err &&
  (err.__isAuthError === true ||
    err.__isStorageError === true ||
    typeof err.code === "string" ||
    /^(Auth|Postgrest|Storage)/.test(err.name ?? ""));

const STORAGE_CODES = ["FILE_TOO_LARGE", "PAYLOAD_TOO_LARGE", "UNAUTHORIZED"];

// Errores internos de los servicios, en inglés porque otras pantallas los reconocen
// por su texto: el usuario ve el mensaje de respaldo
const INTERNAL_MESSAGES = [
  "Invalid invite code",
  "already a member",
  "Owner cannot leave",
  "Message not found",
  "Cannot edit others",
  "Edit window expired",
  "Party is not active",
  "Film is used up",
  "No group ID",
  "No award ID",
];

/** Texto que ve el usuario para un error, con un mensaje de respaldo traducido. */
export function getErrorMessage(err: unknown, fallback?: string): string {
  const error = err as any;
  const fallbackText = fallback ?? t("errors.generic");

  const code: unknown = error?.code;
  if (isAuthErrorCode(code)) return t(`errors.auth.${code}`);
  if (isNetworkError(error)) return t("errors.network");
  // Errores de subida de la app (lib/storage): ya llevan el texto traducido
  if (error?.name === "StorageError" && STORAGE_CODES.includes(error.code)) {
    return error.message;
  }
  if (isSupabaseError(error)) return fallbackText;
  if (error instanceof Error && error.message) {
    if (error.message === "Not authenticated") {
      return t("errors.notAuthenticated");
    }
    if (INTERNAL_MESSAGES.some((text) => error.message.includes(text))) {
      return fallbackText;
    }
    return error.message;
  }
  return fallbackText;
}
