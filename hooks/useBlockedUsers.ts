/**
 * Usuarios bloqueados
 * Lista compartida por toda la app de los usuarios que ha bloqueado la persona,
 * para ocultar sus mensajes y sus fotos.
 */

import { useCallback, useEffect, useSyncExternalStore } from "react";

import { moderationService } from "../services/moderation.service";
import { useAuth } from "./useAuth";

let blockedIds: ReadonlySet<string> = new Set();
let loadedFor: string | null = null;
const listeners = new Set<() => void>();

function setBlocked(next: ReadonlySet<string>) {
  blockedIds = next;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const getSnapshot = () => blockedIds;

async function load(userId: string) {
  loadedFor = userId;
  try {
    const ids = await moderationService.getBlockedIds();
    if (loadedFor === userId) setBlocked(new Set(ids));
  } catch {
    // Se reintentará la próxima vez que se monte una pantalla que lo use
    if (loadedFor === userId) loadedFor = null;
  }
}

export function useBlockedUsers() {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const ids = useSyncExternalStore(subscribe, getSnapshot);

  useEffect(() => {
    if (!userId) {
      if (loadedFor !== null || blockedIds.size > 0) {
        loadedFor = null;
        setBlocked(new Set());
      }
      return;
    }
    if (loadedFor !== userId) load(userId);
  }, [userId]);

  const block = useCallback(async (targetId: string) => {
    await moderationService.block(targetId);
    setBlocked(new Set([...blockedIds, targetId]));
  }, []);

  const unblock = useCallback(async (targetId: string) => {
    await moderationService.unblock(targetId);
    const next = new Set(blockedIds);
    next.delete(targetId);
    setBlocked(next);
  }, []);

  return { blockedIds: ids, block, unblock };
}
