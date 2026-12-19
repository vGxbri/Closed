/**
 * Nota abierta en el editor
 * Carga la nota, la guarda sola mientras se escribe y mezcla al momento lo que cambian los
 * demás. Guardados y lecturas van en cola, de uno en uno, para que nunca se crucen.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";

import {
  fromBlocks,
  isEmptyDoc,
  mergeDocs,
  NoteDoc,
  sameDoc,
  toBlocks,
} from "@/lib/noteDocument";
import { readCache } from "@/lib/queryCache";
import { realtimeChannel } from "@/lib/realtime";
import { notesService } from "@/services/notes.service";
import { Note } from "@/types/database";

const SAVE_DELAY = 800;
const RETRY_DELAY = 5000;

// Lo último guardado en común con el servidor
interface Base {
  doc: NoteDoc;
  updatedAt: string;
}

interface Events {
  /** Ha cambiado el texto desde fuera: hay que recolocar el cursor. */
  onRemoteChange: (before: NoteDoc, after: NoteDoc) => void;
  onLoadFailed: () => void;
  onSaveFailed: () => void;
  /** Alguien ha eliminado la nota. */
  onGone: () => void;
}

const docOf = (note: Note): NoteDoc => ({
  title: note.title,
  lines: fromBlocks(note.content),
});

const time = (date: string) => new Date(date).getTime();

export function useNoteDocument(
  groupId: string,
  noteId: string,
  isNew: boolean,
  events: Events,
) {
  // Desde la lista la nota ya se conoce: se pinta al momento y se refresca por detrás
  const [initial] = useState(() => {
    const cached = isNew
      ? undefined
      : readCache<Note[]>(`notes:${groupId}`)?.find((n) => n.id === noteId);
    return { note: cached ?? null, doc: cached ? docOf(cached) : null };
  });

  const [note, setNote] = useState<Note | null>(initial.note);
  const [doc, setDoc] = useState<NoteDoc>(
    initial.doc ?? { title: "", lines: [] },
  );
  const [isLoading, setIsLoading] = useState(!isNew && !initial.note);
  const [isUnsaved, setIsUnsaved] = useState(false);

  const docRef = useRef(doc);
  const baseRef = useRef<Base | null>(
    initial.note && initial.doc
      ? { doc: initial.doc, updatedAt: initial.note.updated_at }
      : null,
  );
  const sentRef = useRef<NoteDoc | null>(null);
  const queueRef = useRef<Promise<void>>(Promise.resolve());
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const goneRef = useRef(false);
  const failedRef = useRef(false);
  const mountedRef = useRef(true);
  const eventsRef = useRef(events);
  useEffect(() => {
    eventsRef.current = events;
  });

  const markGone = useCallback(() => {
    if (goneRef.current) return;
    goneRef.current = true;
    if (timerRef.current) clearTimeout(timerRef.current);
    if (mountedRef.current) eventsRef.current.onGone();
  }, []);

  // Junta lo que hay en el servidor con lo escrito aquí
  const mergeRemote = useCallback((remote: Note) => {
    const base = baseRef.current;
    setNote(remote);
    if (base && time(remote.updated_at) <= time(base.updatedAt)) return;

    const theirs = docOf(remote);
    const before = docRef.current;
    baseRef.current = { doc: theirs, updatedAt: remote.updated_at };
    // Es nuestro propio guardado, que entró aunque la respuesta se perdiera
    if (sentRef.current && sameDoc(sentRef.current, theirs)) return;
    const merged = base ? mergeDocs(base.doc, before, theirs) : theirs;
    if (sameDoc(merged, before)) return;
    docRef.current = merged;
    setDoc(merged);
    eventsRef.current.onRemoteChange(before, merged);
  }, []);

  const save = useCallback(async () => {
    // Si otra persona guarda a la vez se mezcla y se vuelve a intentar
    for (let attempt = 0; attempt < 5 && !goneRef.current; attempt += 1) {
      const sent = docRef.current;
      const base = baseRef.current;
      if (base ? sameDoc(base.doc, sent) : isEmptyDoc(sent)) return;

      sentRef.current = sent;
      const content = { title: sent.title, content: toBlocks(sent.lines) };
      let saved: Note | null;
      if (base) {
        saved = await notesService.saveNote(noteId, base.updatedAt, content);
      } else {
        try {
          saved = await notesService.createNote(groupId, noteId, content);
        } catch (error) {
          // Ya se creó y la respuesta se perdió por el camino
          if ((error as { code?: string })?.code !== "23505") throw error;
          const existing = await notesService.getNote(noteId);
          if (!existing) throw error;
          baseRef.current = {
            doc: { title: "", lines: [] },
            updatedAt: new Date(0).toISOString(),
          };
          mergeRemote(existing);
          continue;
        }
      }

      if (saved) {
        baseRef.current = { doc: sent, updatedAt: saved.updated_at };
        setNote(saved);
        return;
      }

      const remote = await notesService.getNote(noteId);
      if (!remote) {
        markGone();
        return;
      }
      mergeRemote(remote);
    }
  }, [groupId, noteId, markGone, mergeRemote]);

  const flush = useCallback((): Promise<void> => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
    const run = async () => {
      try {
        await save();
        failedRef.current = false;
        setIsUnsaved(false);
      } catch {
        // Se avisa una vez y se sigue intentando hasta que entre
        if (!failedRef.current) eventsRef.current.onSaveFailed();
        failedRef.current = true;
        setIsUnsaved(true);
      }
    };
    queueRef.current = queueRef.current.then(run);
    return queueRef.current;
  }, [save]);

  const scheduleSave = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => void flush(), SAVE_DELAY);
  }, [flush]);

  useEffect(() => {
    if (!isUnsaved) return;
    const retry = setInterval(() => void flush(), RETRY_DELAY);
    return () => clearInterval(retry);
  }, [isUnsaved, flush]);

  const refresh = useCallback(() => {
    queueRef.current = queueRef.current.then(async () => {
      if (goneRef.current || !mountedRef.current) return;
      // Una nota nueva no existe en el servidor hasta su primer guardado
      if (isNew && !baseRef.current) return;
      try {
        const remote = await notesService.getNote(noteId);
        if (!mountedRef.current) return;
        if (!remote) {
          markGone();
          return;
        }
        mergeRemote(remote);
        setIsLoading(false);
        if (!sameDoc(docRef.current, baseRef.current!.doc)) scheduleSave();
      } catch {
        if (!baseRef.current && mountedRef.current) {
          eventsRef.current.onLoadFailed();
        }
      }
    });
  }, [isNew, noteId, markGone, mergeRemote, scheduleSave]);

  /** Cambia la nota y programa el guardado. */
  const update = useCallback(
    (next: NoteDoc) => {
      docRef.current = next;
      setDoc(next);
      scheduleSave();
    },
    [scheduleSave],
  );

  // Carga inicial y cambios de los demás. El aviso solo dice que hay algo nuevo: el contenido
  // se vuelve a pedir, porque el de tiempo real puede llegar recortado.
  useEffect(() => {
    refresh();
    const channel = realtimeChannel(`note:${noteId}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "notes",
          filter: `id=eq.${noteId}`,
        },
        () => refresh(),
      )
      .on(
        "postgres_changes",
        // Los borrados no se pueden filtrar: solo traen el id
        { event: "DELETE", schema: "public", table: "notes" },
        (payload) => {
          if ((payload.old as { id?: string }).id === noteId) markGone();
        },
      )
      .subscribe((status) => {
        // Lo que cambiara entre la carga y la suscripción
        if (status === "SUBSCRIBED") refresh();
      });

    return () => {
      channel.unsubscribe();
    };
  }, [noteId, refresh, markGone]);

  // En segundo plano la app puede cerrarse: se guarda ya. Al volver, se mira qué ha cambiado.
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") refresh();
      else void flush();
    });
    return () => subscription.remove();
  }, [flush, refresh]);

  // Al salir se guarda lo pendiente; una nota nueva que acaba vacía no se queda
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (goneRef.current) return;
      if (!isNew || !isEmptyDoc(docRef.current)) {
        void flush();
        return;
      }
      if (timerRef.current) clearTimeout(timerRef.current);
      queueRef.current = queueRef.current.then(async () => {
        if (!baseRef.current) return;
        await notesService.deleteNote(groupId, noteId).catch(() => {});
      });
    };
  }, [flush, groupId, isNew, noteId]);

  const togglePin = useCallback(async () => {
    if (!note) return;
    await notesService.togglePin(note.id, note.is_pinned);
    setNote((prev) => (prev ? { ...prev, is_pinned: !note.is_pinned } : prev));
  }, [note]);

  /** Elimina la nota sin que un guardado pendiente la toque después. */
  const remove = useCallback(async () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    goneRef.current = true;
    try {
      await queueRef.current;
      await notesService.deleteNote(groupId, noteId);
    } catch (error) {
      goneRef.current = false;
      throw error;
    }
  }, [groupId, noteId]);

  return { note, doc, docRef, isLoading, isUnsaved, update, togglePin, remove };
}
