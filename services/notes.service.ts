/**
 * Servicio de notas colaborativas
 * Notas con bloques editables por grupo, persistidas en Supabase.
 */

import { deleteNoteImages } from "../lib/noteImages";
import { supabase } from "../lib/supabase";
import { Note, NoteBlock } from "../types/database";

interface NoteContent {
  title: string;
  content: NoteBlock[];
}

class NotesService {
  async getNotes(groupId: string): Promise<Note[]> {
    const { data, error } = await supabase
      .from("notes")
      .select("*")
      .eq("group_id", groupId)
      .order("is_pinned", { ascending: false })
      .order("updated_at", { ascending: false });

    if (error) throw error;

    return (data || []).map(this.parseNote);
  }

  /** La nota, o null si ya no existe. Lanza el error si falla la conexión. */
  async getNote(noteId: string): Promise<Note | null> {
    const { data, error } = await supabase
      .from("notes")
      .select("*")
      .eq("id", noteId)
      .maybeSingle();

    if (error) throw error;

    return data ? this.parseNote(data) : null;
  }

  /** El id lo pone el móvil: la nota se escribe antes de existir en la base de datos. */
  async createNote(
    groupId: string,
    noteId: string,
    { title, content }: NoteContent,
  ): Promise<Note> {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session) throw new Error("Not authenticated");

    const { data, error } = await supabase
      .from("notes")
      .insert({
        id: noteId,
        group_id: groupId,
        title,
        content,
        created_by: session.user.id,
      })
      .select()
      .single();

    if (error) throw error;

    return this.parseNote(data);
  }

  /**
   * Guarda solo si nadie la ha cambiado desde `knownUpdatedAt`; si no, devuelve null.
   * La fecha nueva la pone el servidor (trigger `notes_touch`).
   */
  async saveNote(
    noteId: string,
    knownUpdatedAt: string,
    { title, content }: NoteContent,
  ): Promise<Note | null> {
    const { data, error } = await supabase
      .from("notes")
      .update({ title, content })
      .eq("id", noteId)
      .eq("updated_at", knownUpdatedAt)
      .select()
      .maybeSingle();

    if (error) throw error;

    return data ? this.parseNote(data) : null;
  }

  async togglePin(noteId: string, currentlyPinned: boolean): Promise<void> {
    const { error } = await supabase
      .from("notes")
      .update({ is_pinned: !currentlyPinned })
      .eq("id", noteId);

    if (error) throw error;
  }

  async deleteNote(groupId: string, noteId: string): Promise<void> {
    const { data, error } = await supabase
      .from("notes")
      .delete()
      .eq("id", noteId)
      .select("id");

    if (error) throw error;

    // Si la base de datos no ha dejado borrarla, sus imágenes se quedan
    if (data?.length) void deleteNoteImages(groupId, noteId);
  }

  /** Normaliza content a array al parsear desde la BD. */
  private parseNote(raw: Record<string, unknown>): Note {
    return {
      ...raw,
      content: Array.isArray(raw.content) ? raw.content : [],
    } as Note;
  }
}

export const notesService = new NotesService();
