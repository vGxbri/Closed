/**
 * Canales de tiempo real
 * Crea canales de Supabase con nombre único para cada suscripción.
 */

import { supabase } from "./supabase";

let sequence = 0;

// Supabase devuelve el canal existente si se pide otro con el mismo nombre. Al
// salir y volver rápido a una pantalla, ese canal aún se está cerrando: la
// suscripción nueva no llega a unirse y se queda muerta. Con un sufijo propio
// cada suscripción tiene su canal.
export function realtimeChannel(name: string) {
  sequence += 1;
  return supabase.channel(`${name}:${sequence}`);
}
