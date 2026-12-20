/**
 * Imágenes del Bloc
 * Cada nota guarda las suyas en una carpeta propia. El tamaño va en el nombre del archivo, para
 * dejarles el hueco justo antes de descargarlas.
 */

import { preparePhoto } from "@/lib/mediaProcessing";
import { uploadMediaToStorage } from "@/lib/storage";
import { supabase, SUPABASE_URL } from "@/lib/supabase";

const BUCKET = "notes";
const PUBLIC_URL = `${SUPABASE_URL}/storage/v1/object/public/${BUCKET}/`;
// De sobra para el ancho de un móvil
const MAX_SIDE = 1600;

const folderOf = (groupId: string, noteId: string) => `${groupId}/${noteId}`;

export const imageUrl = (path: string) => `${PUBLIC_URL}${path}`;

export const imagePath = (url: string) =>
  url.startsWith(PUBLIC_URL) ? url.slice(PUBLIC_URL.length) : undefined;

export function imageSize(path: string): { width: number; height: number } {
  const match = /_(\d+)x(\d+)\.\w+$/.exec(path);
  const width = Number(match?.[1]);
  const height = Number(match?.[2]);
  return width > 0 && height > 0
    ? { width, height }
    : { width: 1200, height: 900 };
}

/** Reduce la imagen y la sube. Devuelve su ruta, que es lo que se guarda en la nota. */
export async function uploadNoteImage(
  groupId: string,
  noteId: string,
  image: { uri: string; width: number; height: number },
  onProgress?: (fraction: number) => void,
): Promise<string> {
  const photo = await preparePhoto(image.uri, {
    maxSide: MAX_SIDE,
    withThumbnail: false,
  });
  const width = Math.round(photo.width ?? image.width);
  const height = Math.round(photo.height ?? image.height);
  const extension = /\.(\w+)$/.exec(photo.uri)?.[1].toLowerCase() ?? "jpg";
  const name = `${Date.now()}${Math.random().toString(36).slice(2, 8)}`;
  const { storagePath } = await uploadMediaToStorage({
    bucket: BUCKET,
    folder: folderOf(groupId, noteId),
    uri: photo.uri,
    fileName: `${name}_${width}x${height}.${extension}`,
    onProgress,
  });
  return storagePath;
}

/** Borra todas las imágenes de una nota eliminada. */
export async function deleteNoteImages(groupId: string, noteId: string) {
  const folder = folderOf(groupId, noteId);
  const bucket = supabase.storage.from(BUCKET);
  try {
    const { data } = await bucket.list(folder, { limit: 1000 });
    if (data?.length) {
      await bucket.remove(data.map((file) => `${folder}/${file.name}`));
    }
  } catch {
    // La nota ya no existe: no hay nada que deshacer ni que contar
  }
}
