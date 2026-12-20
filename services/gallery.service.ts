/**
 * Servicio de galería grupal
 * Subida y listado de imágenes compartidas en Supabase Storage.
 */

import {
  profileWithGroupMembersSelect,
  resolveMemberProfileForGroup,
} from "../lib/memberProfile";
import { supabase } from "../lib/supabase";
import {
  PreparedMedia,
  preparePhoto,
  prepareVideo,
} from "../lib/mediaProcessing";
import { deleteMediaFromStorage, uploadMediaToStorage } from "../lib/storage";
import { trackUploads } from "../lib/uploadProgress";
import { GalleryImage, GalleryImageWithUser } from "../types/database";

function mapGalleryImageWithGroupUploader(
  image: GalleryImageWithUser,
  groupId: string,
): GalleryImageWithUser {
  if (!image.uploader) return image;

  const resolved = resolveMemberProfileForGroup(
    image.uploader as Parameters<typeof resolveMemberProfileForGroup>[0],
    groupId,
  );

  if (!resolved) return image;

  return {
    ...image,
    uploader: {
      ...image.uploader,
      display_name: resolved.display_name,
      avatar_url: resolved.avatar_url,
    },
  };
}

const BUCKET = "gallery";
export const GALLERY_PAGE_SIZE = 30;
const VIDEO_EXTENSIONS = ["mp4", "mov", "quicktime", "m4v"];

/** Lo que hace falta de cada archivo elegido en el selector. */
export interface GalleryUploadAsset {
  uri: string;
  type?: string | null;
  width?: number;
  height?: number;
}

export const galleryService = {
  async getGroupImages(
    groupId: string,
    page: number = 0,
  ): Promise<GalleryImageWithUser[]> {
    const from = page * GALLERY_PAGE_SIZE;
    const to = from + GALLERY_PAGE_SIZE - 1;

    const { data, error } = await supabase
      .from("gallery_images")
      .select(
        `
        *,
        uploader:profiles!gallery_images_uploaded_by_profiles_fk(${profileWithGroupMembersSelect})
      `,
      )
      .eq("group_id", groupId)
      .order("created_at", { ascending: false })
      .range(from, to);

    if (error) throw error;
    return ((data || []) as unknown as GalleryImageWithUser[]).map((image) =>
      mapGalleryImageWithGroupUploader(image, groupId),
    );
  },

  async getRandomPreviewImage(groupId: string): Promise<string | null> {
    const { count, error: countError } = await supabase
      .from("gallery_images")
      .select("*", { count: "exact", head: true })
      .eq("group_id", groupId)
      .eq("media_type", "image");

    if (countError || !count || count === 0) return null;

    const randomOffset = Math.floor(Math.random() * count);

    const { data, error } = await supabase
      .from("gallery_images")
      .select("media_url")
      .eq("group_id", groupId)
      .eq("media_type", "image")
      .order("created_at", { ascending: false })
      .range(randomOffset, randomOffset)
      .single();

    if (error || !data) return null;
    return data.media_url;
  },

  async getLatestImage(groupId: string): Promise<string | null> {
    const { data, error } = await supabase
      .from("gallery_images")
      .select("media_url")
      .eq("group_id", groupId)
      .eq("media_type", "image")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error || !data) return null;
    return data.media_url;
  },

  async getLatestImages(groupId: string, limit: number): Promise<string[]> {
    const { data, error } = await supabase
      .from("gallery_images")
      .select("media_url")
      .eq("group_id", groupId)
      .eq("media_type", "image")
      .order("created_at", { ascending: false })
      .limit(limit);

    if (error || !data) return [];
    return data.map((image) => image.media_url);
  },

  async getImageCount(groupId: string): Promise<number> {
    const { count, error } = await supabase
      .from("gallery_images")
      .select("*", { count: "exact", head: true })
      .eq("group_id", groupId);

    if (error) return 0;
    return count || 0;
  },

  /**
   * Sube una foto o un vídeo con su miniatura. Las fotos se comprimen antes en el móvil;
   * la miniatura va en `<grupo>/thumbs/` junto al original.
   */
  async uploadMedia(
    groupId: string,
    asset: GalleryUploadAsset,
    caption?: string,
    onProgress?: (fraction: number) => void,
  ): Promise<GalleryImage> {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) throw new Error("Not authenticated");

    const extension = asset.uri.split(".").pop()?.toLowerCase() || "jpg";
    const isVideo =
      asset.type === "video" || VIDEO_EXTENSIONS.includes(extension);

    // Si el procesado falla se sube el original, sin miniatura
    let prepared: PreparedMedia;
    try {
      prepared = isVideo
        ? await prepareVideo(asset.uri, asset)
        : await preparePhoto(asset.uri);
    } catch {
      prepared = {
        uri: asset.uri,
        width: asset.width ?? null,
        height: asset.height ?? null,
        thumbnailUri: null,
      };
    }

    const baseName = `${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
    const finalExtension =
      prepared.uri.split(".").pop()?.toLowerCase() || extension;

    const result = await uploadMediaToStorage({
      bucket: BUCKET,
      folder: groupId,
      uri: prepared.uri,
      fileName: `${baseName}.${finalExtension}`,
      onProgress,
    });

    let thumbnailUrl: string | null = null;
    if (prepared.thumbnailUri) {
      try {
        const thumb = await uploadMediaToStorage({
          bucket: BUCKET,
          folder: `${groupId}/thumbs`,
          uri: prepared.thumbnailUri,
          fileName: `${baseName}.jpg`,
          contentType: "image/jpeg",
        });
        thumbnailUrl = thumb.publicUrl;
      } catch {
        // La cuadrícula usará el original
      }
    }

    const { data, error } = await supabase
      .from("gallery_images")
      .insert({
        group_id: groupId,
        uploaded_by: user.id,
        media_url: result.publicUrl,
        thumbnail_url: thumbnailUrl,
        media_type: isVideo ? "video" : "image",
        file_size: result.fileSize,
        width: prepared.width ? Math.round(prepared.width) : null,
        height: prepared.height ? Math.round(prepared.height) : null,
        caption: caption || null,
      })
      .select()
      .single();

    if (error) {
      // Sin fila en la tabla, los archivos quedarían huérfanos en el bucket
      await Promise.all([
        deleteMediaFromStorage(BUCKET, result.publicUrl).catch(() => {}),
        thumbnailUrl
          ? deleteMediaFromStorage(BUCKET, thumbnailUrl).catch(() => {})
          : Promise.resolve(),
      ]);
      throw error;
    }
    return data as GalleryImage;
  },

  /** Sube de una en una, con el avance en el indicador global. */
  async uploadMultipleMedia(
    groupId: string,
    assets: GalleryUploadAsset[],
  ): Promise<GalleryImage[]> {
    return trackUploads(assets.length, async ({ onProgress, onFileDone }) => {
      const results: GalleryImage[] = [];
      for (const asset of assets) {
        results.push(
          await this.uploadMedia(groupId, asset, undefined, onProgress),
        );
        onFileDone();
      }
      return results;
    });
  },

  async getStorageUsed(groupId: string): Promise<number> {
    const { data, error } = await supabase
      .from("gallery_images")
      .select("file_size")
      .eq("group_id", groupId);

    if (error || !data) return 0;
    return data.reduce((sum, row) => sum + (row.file_size || 0), 0);
  },

  async deleteImage(
    image: Pick<GalleryImage, "id" | "media_url" | "thumbnail_url">,
  ): Promise<void> {
    await Promise.all([
      deleteMediaFromStorage(BUCKET, image.media_url),
      image.thumbnail_url
        ? deleteMediaFromStorage(BUCKET, image.thumbnail_url)
        : Promise.resolve(),
    ]);

    const { error } = await supabase
      .from("gallery_images")
      .delete()
      .eq("id", image.id);

    if (error) throw error;
  },
};
