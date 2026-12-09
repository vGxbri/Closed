/**
 * Caché en memoria de lecturas
 * Guarda el último resultado de cada consulta para pintar al instante al volver
 * a una pantalla mientras se refresca por detrás. Vive mientras la app está
 * abierta y se vacía al cerrar sesión.
 */

import { SetStateAction, useCallback, useRef, useState } from "react";

const store = new Map<string, unknown>();

export function readCache<T>(key: string | null | undefined): T | undefined {
  return key ? (store.get(key) as T | undefined) : undefined;
}

export function isCached(key: string | null | undefined): boolean {
  return !!key && store.has(key);
}

/** Guarda un valor; `null` o `undefined` lo borran para no fingir datos. */
export function writeCache<T>(key: string | null | undefined, value: T) {
  if (!key) return;
  if (value === null || value === undefined) {
    store.delete(key);
  } else {
    store.set(key, value);
  }
}

export function clearCache() {
  store.clear();
}

/**
 * Estado que arranca con lo guardado en la caché y la actualiza en cada cambio.
 * La clave se lee solo al montar: cada pantalla trabaja con un único grupo.
 */
export function useCachedState<T>(
  key: string | null | undefined,
  initial: T,
): [T, (value: SetStateAction<T>) => void] {
  const [state, setState] = useState<T>(() => readCache<T>(key) ?? initial);
  const keyRef = useRef(key);

  const setAndCache = useCallback((value: SetStateAction<T>) => {
    setState((prev) => {
      const next =
        typeof value === "function" ? (value as (prev: T) => T)(prev) : value;
      writeCache(keyRef.current, next);
      return next;
    });
  }, []);

  return [state, setAndCache];
}
