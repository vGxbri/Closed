/**
 * Fotograma de un vídeo, local o remoto, para usarlo de miniatura
 */

import {
  createVideoPlayer,
  type VideoPlayer,
  type VideoThumbnail,
} from "expo-video";
import { Platform } from "react-native";

// El primer fotograma a veces es negro: se toma uno un poco después
const FRAME_TIME = 0.5;
// Un vídeo que no termina de cargar no debe bloquear la subida ni la cola de miniaturas
const LOAD_TIMEOUT = 15000;

// En iOS el reproductor carga el vídeo por detrás, y hasta que acaba
// `generateThumbnailsAsync` devuelve una lista vacía sin dar error.
// Devuelve la duración en segundos.
const waitForSource = (player: VideoPlayer): Promise<number> =>
  new Promise((resolve, reject) => {
    const finish = (settle: () => void) => {
      clearTimeout(timer);
      loaded.remove();
      status.remove();
      settle();
    };
    const loaded = player.addListener(
      "sourceLoad",
      ({ videoSource, duration }) => {
        if (videoSource) finish(() => resolve(duration));
      },
    );
    const status = player.addListener("statusChange", (event) => {
      if (event.status === "error") {
        finish(() => reject(new Error(event.error?.message)));
      }
    });
    const timer = setTimeout(
      () => finish(() => reject(new Error("Video load timeout"))),
      LOAD_TIMEOUT,
    );
  });

/** Fotograma del principio del vídeo, o null si no se pudo sacar. Quien lo pide lo libera. */
export async function captureVideoFrame(
  uri: string,
  maxSide: number,
): Promise<VideoThumbnail | null> {
  const player = createVideoPlayer(uri);
  try {
    player.muted = true;
    let time = FRAME_TIME;
    // Android lee el archivo directamente, sin esperar al reproductor
    if (Platform.OS === "ios") {
      const duration = await waitForSource(player);
      if (duration > 0) time = Math.min(FRAME_TIME, duration / 2);
    }
    const [frame] = await player.generateThumbnailsAsync(time, {
      maxWidth: maxSide,
      maxHeight: maxSide,
    });
    return frame ?? null;
  } catch (error) {
    if (__DEV__) console.warn("No se pudo sacar la miniatura del vídeo", error);
    return null;
  } finally {
    player.release();
  }
}
