/**
 * Comprueba si un archivo remoto existe antes de dárselo a un reproductor
 * Un vídeo borrado del bucket hace que expo-video llene la consola de avisos
 * al cargar sus pistas: con una petición HEAD se sabe antes y se pinta un aviso.
 */

import { useEffect, useState } from "react";

export type RemoteMediaStatus = "checking" | "available" | "missing";

// Una comprobación por URL para toda la sesión: los archivos no reaparecen
const cache = new Map<string, RemoteMediaStatus>();
const pending = new Map<string, Promise<RemoteMediaStatus>>();

async function check(url: string): Promise<RemoteMediaStatus> {
  try {
    const response = await fetch(url, { method: "HEAD" });
    // Supabase responde 400 (no 404) cuando el objeto no existe
    if (response.ok) return "available";
    return response.status >= 400 && response.status < 500
      ? "missing"
      : "available";
  } catch {
    // Sin red no se sabe: que lo intente el reproductor
    return "available";
  }
}

function loadStatus(url: string): Promise<RemoteMediaStatus> {
  let promise = pending.get(url);
  if (!promise) {
    promise = check(url).then((status) => {
      cache.set(url, status);
      pending.delete(url);
      return status;
    });
    pending.set(url, promise);
  }
  return promise;
}

export function useRemoteMediaAvailable(
  url: string | null | undefined,
): RemoteMediaStatus {
  // Se guarda junto a su URL para no mostrar el resultado de otra anterior
  const [result, setResult] = useState<{
    url: string;
    status: RemoteMediaStatus;
  } | null>(null);

  useEffect(() => {
    if (!url || cache.has(url)) return;
    let active = true;
    loadStatus(url).then((status) => {
      if (active) setResult({ url, status });
    });
    return () => {
      active = false;
    };
  }, [url]);

  if (!url) return "missing";
  const known = cache.get(url);
  if (known) return known;
  if (result?.url === url) return result.status;
  return "checking";
}
