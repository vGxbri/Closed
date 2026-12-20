/**
 * Progreso de las subidas
 * Suma el avance de todo lo que se está subiendo en la app, venga de la pantalla que venga,
 * para que lo pinte el indicador global (`components/ui/UploadIndicator`).
 */

import { useSyncExternalStore } from "react";

export interface UploadProgress {
  /** Archivo por el que va, empezando en 1. */
  current: number;
  total: number;
  /** Avance de todos los archivos juntos, de 0 a 1. */
  fraction: number;
}

interface UploadJob {
  total: number;
  done: number;
  /** Parte subida del archivo en curso, de 0 a 1. */
  fraction: number;
  active: boolean;
}

export interface UploadReporter {
  onProgress: (fraction: number) => void;
  onFileDone: () => void;
}

// Los trabajos terminados se quedan hasta que acaban todos: si no, la cuenta iría hacia atrás
let jobs: UploadJob[] = [];
let snapshot: UploadProgress | null = null;
const listeners = new Set<() => void>();

function computeSnapshot(): UploadProgress | null {
  if (!jobs.some((job) => job.active)) return null;
  const total = jobs.reduce((sum, job) => sum + job.total, 0);
  const done = jobs.reduce((sum, job) => sum + job.done, 0);
  const uploaded = jobs.reduce((sum, job) => sum + job.done + job.fraction, 0);
  return {
    current: Math.min(done + 1, total),
    total,
    // El 100 % se reserva para cuando también está guardado, y entonces el aviso se va
    fraction: Math.min(Math.floor((uploaded / total) * 100) / 100, 0.99),
  };
}

function publish() {
  const next = computeSnapshot();
  if (!next) jobs = [];
  // iOS avisa muchas veces por segundo: solo se repinta si cambia lo que se ve
  if (
    next?.current === snapshot?.current &&
    next?.total === snapshot?.total &&
    next?.fraction === snapshot?.fraction
  ) {
    return;
  }
  snapshot = next;
  listeners.forEach((listener) => listener());
}

/** Enseña el progreso de `total` archivos mientras dura `run`, acabe bien o mal. */
export async function trackUploads<T>(
  total: number,
  run: (reporter: UploadReporter) => Promise<T>,
): Promise<T> {
  const job: UploadJob = { total, done: 0, fraction: 0, active: true };
  jobs.push(job);
  publish();

  try {
    const result = await run({
      onProgress: (fraction) => {
        job.fraction = Math.min(Math.max(fraction, job.fraction), 1);
        publish();
      },
      onFileDone: () => {
        job.done = Math.min(job.done + 1, total);
        job.fraction = 0;
        publish();
      },
    });
    job.done = total;
    return result;
  } finally {
    // Si ha fallado, lo que no llegó a subir deja de contar
    job.total = job.done;
    job.fraction = 0;
    job.active = false;
    publish();
  }
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** Progreso de lo que se está subiendo, o null si no se sube nada. */
export const useUploadProgress = () =>
  useSyncExternalStore(subscribe, () => snapshot);

/** Si hay algo subiéndose. Solo repinta al empezar y al terminar. */
export const useIsUploading = () =>
  useSyncExternalStore(subscribe, () => snapshot !== null);
