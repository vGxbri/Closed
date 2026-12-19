/**
 * Preparación de medios antes de subirlos
 * Comprime las fotos y genera miniaturas en el propio móvil, sin transformaciones de Supabase.
 */

import { requireOptionalNativeModule } from "expo";
import { Platform } from "react-native";

// Lado mayor de la foto que se guarda: de sobra para verla a pantalla completa
const MAX_PHOTO_SIDE = 2048;
const PHOTO_QUALITY = 0.8;
// Lado menor de la miniatura: una celda de la cuadrícula a 3x
const THUMB_SHORT_SIDE = 400;
const THUMB_QUALITY = 0.7;

// El módulo nativo solo está en las builds que ya lo incluyen; en las anteriores
// se sube el original sin miniatura, como hasta ahora
export const canProcessMedia =
  Platform.OS !== "web" &&
  requireOptionalNativeModule("ExpoImageManipulator") != null;

export interface PreparedMedia {
  uri: string;
  width: number | null;
  height: number | null;
  /** Archivo local de la miniatura, o null si no se pudo generar. */
  thumbnailUri: string | null;
}

interface Releasable {
  release: () => void;
}

// Los objetos nativos guardan la imagen decodificada: se liberan en cuanto dejan de hacer falta
const releaseAll = (...objects: (Releasable | null | undefined)[]) => {
  for (const object of objects) {
    try {
      object?.release();
    } catch {
      // Ya liberado
    }
  }
};

const getManipulator = () => import("expo-image-manipulator");

type ImageSource = Parameters<
  Awaited<ReturnType<typeof getManipulator>>["ImageManipulator"]["manipulate"]
>[0];

// Guarda una miniatura JPEG de la imagen con su lado menor reducido a THUMB_SHORT_SIDE
async function saveThumbnail(
  source: ImageSource,
  width: number,
  height: number,
): Promise<string> {
  const { ImageManipulator, SaveFormat } = await getManipulator();
  const scale = Math.min(1, THUMB_SHORT_SIDE / Math.min(width, height));
  const context = ImageManipulator.manipulate(source);
  if (scale < 1) {
    context.resize({
      width: Math.round(width * scale),
      height: Math.round(height * scale),
    });
  }
  const thumb = await context.renderAsync();
  try {
    const saved = await thumb.saveAsync({
      compress: THUMB_QUALITY,
      format: SaveFormat.JPEG,
    });
    return saved.uri;
  } finally {
    releaseAll(thumb, context);
  }
}

interface PhotoOptions {
  maxSide?: number;
  withThumbnail?: boolean;
}

/** Reduce la foto a `maxSide`, la guarda como JPEG y genera su miniatura. */
export async function preparePhoto(
  uri: string,
  { maxSide = MAX_PHOTO_SIDE, withThumbnail = true }: PhotoOptions = {},
): Promise<PreparedMedia> {
  if (!canProcessMedia) {
    return { uri, width: null, height: null, thumbnailUri: null };
  }

  const { ImageManipulator, SaveFormat } = await getManipulator();

  const sourceContext = ImageManipulator.manipulate(uri);
  const original = await sourceContext.renderAsync();
  const fullContext = ImageManipulator.manipulate(original);

  try {
    const scale = Math.min(
      1,
      maxSide / Math.max(original.width, original.height),
    );
    if (scale < 1) {
      fullContext.resize({
        width: Math.round(original.width * scale),
        height: Math.round(original.height * scale),
      });
    }

    const full = await fullContext.renderAsync();
    try {
      const saved = await full.saveAsync({
        compress: PHOTO_QUALITY,
        format: SaveFormat.JPEG,
      });

      let thumbnailUri: string | null = null;
      if (withThumbnail) {
        try {
          thumbnailUri = await saveThumbnail(full, full.width, full.height);
        } catch {
          // Sin miniatura la cuadrícula usa la foto entera
        }
      }

      return {
        uri: saved.uri,
        width: saved.width,
        height: saved.height,
        thumbnailUri,
      };
    } finally {
      releaseAll(full);
    }
  } finally {
    releaseAll(original, fullContext, sourceContext);
  }
}

/** Genera la miniatura de un vídeo a partir de un fotograma del principio. */
export async function prepareVideo(
  uri: string,
  size?: { width?: number; height?: number },
): Promise<PreparedMedia> {
  const width = size?.width || null;
  const height = size?.height || null;

  if (!canProcessMedia) {
    return { uri, width, height, thumbnailUri: null };
  }

  const { createVideoPlayer } = await import("expo-video");
  const player = createVideoPlayer(uri);
  player.muted = true;

  try {
    // El primer fotograma a veces es negro: se toma uno un poco después
    const [frame] = await player.generateThumbnailsAsync(0.5, {
      maxWidth: 1080,
      maxHeight: 1080,
    });
    if (!frame) return { uri, width, height, thumbnailUri: null };

    try {
      const thumbnailUri = await saveThumbnail(
        frame,
        frame.width,
        frame.height,
      );
      return {
        uri,
        width: width ?? frame.width,
        height: height ?? frame.height,
        thumbnailUri,
      };
    } finally {
      releaseAll(frame);
    }
  } catch {
    return { uri, width, height, thumbnailUri: null };
  } finally {
    releaseAll(player);
  }
}
