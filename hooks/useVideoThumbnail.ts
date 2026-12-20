/**
 * Miniatura de un vídeo remoto
 * Para los vídeos subidos sin miniatura: saca un fotograma en el móvil y lo guarda en memoria.
 */

import { captureVideoFrame } from "@/lib/videoFrame";
import type { VideoThumbnail } from "expo-video";
import { useEffect, useState } from "react";

// Un fotograma por vídeo para toda la sesión: la cuadrícula y el visor comparten el mismo
const cache = new Map<string, VideoThumbnail>();
const pending = new Map<string, Promise<VideoThumbnail | null>>();

// Cada fotograma descarga el principio del vídeo: como mucho dos a la vez
const MAX_CONCURRENT = 2;
let running = 0;
const queue: (() => void)[] = [];

const runQueued = <T>(task: () => Promise<T>): Promise<T> =>
  new Promise<T>((resolve, reject) => {
    const start = () => {
      running++;
      task()
        .then(resolve, reject)
        .finally(() => {
          running--;
          queue.shift()?.();
        });
    };
    if (running < MAX_CONCURRENT) start();
    else queue.push(start);
  });

function loadVideoThumbnail(url: string): Promise<VideoThumbnail | null> {
  const cached = cache.get(url);
  if (cached) return Promise.resolve(cached);
  let promise = pending.get(url);
  if (!promise) {
    promise = runQueued(() => captureVideoFrame(url, 400)).then((frame) => {
      // Si falla no se guarda: se reintenta la próxima vez que se vea
      if (frame) cache.set(url, frame);
      pending.delete(url);
      return frame;
    });
    pending.set(url, promise);
  }
  return promise;
}

/** Fotograma del vídeo, o null mientras se genera o si no se pudo. Sin url no hace nada. */
export function useVideoThumbnail(url: string | null): VideoThumbnail | null {
  const [frame, setFrame] = useState<VideoThumbnail | null>(() =>
    url ? (cache.get(url) ?? null) : null,
  );

  useEffect(() => {
    if (!url) return;
    let active = true;
    loadVideoThumbnail(url).then((result) => {
      if (active) setFrame(result);
    });
    return () => {
      active = false;
    };
  }, [url]);

  return url ? frame : null;
}
