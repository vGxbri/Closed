/**
 * Servicio de moderación
 * Reportes de contenido y bloqueo de usuarios (App Store 1.2).
 */

import { supabase } from "../lib/supabase";
import { Profile } from "../types/database";

export type ReportReason =
  "spam" | "harassment" | "sexual" | "violence" | "hate" | "other";

export type ReportContentType = "message" | "gallery_image" | "user";

export const REPORT_REASONS: { value: ReportReason; label: string }[] = [
  { value: "harassment", label: "Acoso o insultos" },
  { value: "sexual", label: "Contenido sexual" },
  { value: "violence", label: "Violencia o amenazas" },
  { value: "hate", label: "Odio o discriminación" },
  { value: "spam", label: "Spam" },
  { value: "other", label: "Otro motivo" },
];

export interface ReportInput {
  contentType: ReportContentType;
  /** Id del mensaje o de la foto. No hace falta para reportar a un usuario. */
  contentId?: string;
  reportedUserId: string;
  groupId: string;
  reason: ReportReason;
}

export type BlockedProfile = Pick<
  Profile,
  "id" | "display_name" | "avatar_url"
>;

async function currentUserId(): Promise<string> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Not authenticated");
  return user.id;
}

export const moderationService = {
  async report(input: ReportInput): Promise<void> {
    const reporterId = await currentUserId();
    // El autor, el grupo y una copia del contenido los completa la base de datos
    const { data, error } = await supabase
      .from("content_reports")
      .insert({
        reporter_id: reporterId,
        content_type: input.contentType,
        content_id: input.contentId ?? null,
        reported_user_id: input.reportedUserId,
        group_id: input.groupId,
        reason: input.reason,
      })
      .select("id")
      .single();
    if (error) throw error;

    // Aviso por correo para revisarlo a tiempo. Si falla, el reporte ya está guardado.
    supabase.functions
      .invoke("notify-report", { body: { reportId: data.id } })
      .catch(() => {});
  },

  async getBlockedIds(): Promise<string[]> {
    const { data, error } = await supabase
      .from("user_blocks")
      .select("blocked_id");
    if (error) throw error;
    return (data ?? []).map((row) => row.blocked_id as string);
  },

  async getBlockedProfiles(ids: string[]): Promise<BlockedProfile[]> {
    if (ids.length === 0) return [];
    const { data, error } = await supabase
      .from("profiles")
      .select("id, display_name, avatar_url")
      .in("id", ids);
    if (error) throw error;
    return data ?? [];
  },

  async block(userId: string): Promise<void> {
    const blockerId = await currentUserId();
    const { error } = await supabase
      .from("user_blocks")
      .upsert(
        { blocker_id: blockerId, blocked_id: userId },
        { onConflict: "blocker_id,blocked_id", ignoreDuplicates: true },
      );
    if (error) throw error;
  },

  async unblock(userId: string): Promise<void> {
    const blockerId = await currentUserId();
    const { error } = await supabase
      .from("user_blocks")
      .delete()
      .eq("blocker_id", blockerId)
      .eq("blocked_id", userId);
    if (error) throw error;
  },
};
