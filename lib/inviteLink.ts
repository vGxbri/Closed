/**
 * Enlaces de invitación
 * Generación y normalización de URLs y códigos para unirse a grupos cerrados.
 */

import * as Linking from "expo-linking";
import { t } from "@/lib/i18n";

export function normalizeInviteCode(code: string | string[] | undefined): string | null {
  const raw = Array.isArray(code) ? code[0] : code;
  const normalized = raw?.trim().toUpperCase();
  return normalized || null;
}

export function getGroupInviteUrl(inviteCode: string): string {
  const code = normalizeInviteCode(inviteCode);
  if (!code) {
    return Linking.createURL("/join");
  }
  return Linking.createURL(`/join/${encodeURIComponent(code)}`);
}

export function getInviteShareMessage(groupName: string, inviteCode: string): string {
  const code = normalizeInviteCode(inviteCode) ?? inviteCode.trim().toUpperCase();
  const url = getGroupInviteUrl(code);

  return [
    t("invite.message.intro", { name: groupName }),
    "",
    t("invite.message.code", { code }),
    "",
    t("invite.message.openLink"),
    url,
    "",
    t("invite.message.fallback"),
  ].join("\n");
}
