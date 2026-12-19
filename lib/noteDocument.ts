/**
 * Documento de una nota
 * El editor trabaja con líneas (texto seguido, subtítulos y casillas) y en la base de datos
 * siguen los bloques de siempre. Aquí están la conversión, las operaciones de escritura y la
 * mezcla de cambios cuando varias personas editan la misma nota. Sin React: son funciones puras.
 */

import type { NoteBlock } from "@/types/database";

export type NoteLineType = "text" | "heading" | "check";

/** El texto normal seguido va en una sola línea con saltos; cada casilla es la suya. */
export interface NoteLine {
  id: string;
  type: NoteLineType;
  value: string;
  checked?: boolean;
}

export interface NoteDoc {
  title: string;
  lines: NoteLine[];
}

/** Selección dentro de una línea. */
export interface Caret {
  id: string;
  start: number;
  end: number;
}

interface Edit {
  lines: NoteLine[];
  caret: Caret;
}

export const genLineId = () =>
  `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

const caretAt = (id: string, offset: number): Caret => ({
  id,
  start: offset,
  end: offset,
});

const newLine = (type: NoteLineType, value = ""): NoteLine =>
  type === "check"
    ? { id: genLineId(), type, value, checked: false }
    : { id: genLineId(), type, value };

const withType = (line: NoteLine, type: NoteLineType): NoteLine =>
  type === "check"
    ? { id: line.id, type, value: line.value, checked: line.checked ?? false }
    : { id: line.id, type, value: line.value };

// --- Conversión con los bloques guardados ---

export function fromBlocks(blocks: NoteBlock[]): NoteLine[] {
  const seen = new Set<string>();
  const lines: NoteLine[] = [];
  // Los ids tienen que ser únicos y salir iguales en todos los móviles
  const add = (line: NoteLine) => {
    let id = line.id;
    for (let n = 2; seen.has(id); n += 1) id = `${line.id}-${n}`;
    seen.add(id);
    lines.push({ ...line, id });
  };

  (blocks ?? []).forEach((block, index) => {
    const id = block.id || `b${index}`;
    if (block.type === "checklist") {
      (block.items ?? []).forEach((item, itemIndex) =>
        add({
          id: item.id || `${id}-i${itemIndex}`,
          type: "check",
          value: item.text ?? "",
          checked: !!item.checked,
        }),
      );
    } else {
      add({
        id,
        type: block.type === "heading" ? "heading" : "text",
        value: block.value ?? "",
      });
    }
  });

  return joinTexts(lines).lines;
}

export function toBlocks(lines: NoteLine[]): NoteBlock[] {
  const blocks: NoteBlock[] = [];
  for (const line of lines) {
    if (line.type !== "check") {
      blocks.push({ id: line.id, type: line.type, value: line.value });
      continue;
    }
    const item = { id: line.id, text: line.value, checked: !!line.checked };
    const last = blocks[blocks.length - 1];
    if (last?.type === "checklist") {
      last.items!.push(item);
    } else {
      blocks.push({
        id: `list-${line.id}`,
        type: "checklist",
        value: "",
        items: [item],
      });
    }
  }
  return blocks;
}

const sameLine = (a: NoteLine, b: NoteLine) =>
  a.type === b.type && a.value === b.value && !!a.checked === !!b.checked;

export const sameDoc = (a: NoteDoc, b: NoteDoc) =>
  a === b ||
  (a.title === b.title &&
    a.lines.length === b.lines.length &&
    a.lines.every((l, i) => l.id === b.lines[i].id && sameLine(l, b.lines[i])));

export const isEmptyDoc = (doc: NoteDoc) =>
  !doc.title.trim() && doc.lines.every((line) => !line.value.trim());

// --- Cambios desde la barra ---

/** Une los textos seguidos en una sola línea, la primera, y recoloca el cursor. */
export function joinTexts(
  lines: NoteLine[],
  caret?: Caret,
): { lines: NoteLine[]; caret?: Caret } {
  const out: NoteLine[] = [];
  let nextCaret = caret;
  for (const line of lines) {
    const prev = out[out.length - 1];
    if (prev?.type === "text" && line.type === "text") {
      const shift = prev.value.length + 1;
      if (nextCaret?.id === line.id) {
        nextCaret = {
          id: prev.id,
          start: nextCaret.start + shift,
          end: nextCaret.end + shift,
        };
      }
      out[out.length - 1] = { ...prev, value: `${prev.value}\n${line.value}` };
    } else {
      out.push(line);
    }
  }
  return { lines: out, caret: nextCaret };
}

const joined = (lines: NoteLine[], caret: Caret): Edit => {
  const result = joinTexts(lines, caret);
  return { lines: result.lines, caret: result.caret ?? caret };
};

/** Convierte los renglones seleccionados en casillas o subtítulos, o los devuelve a texto. */
export function toggleType(
  lines: NoteLine[],
  caret: Caret,
  target: "check" | "heading",
): Edit {
  const index = lines.findIndex((l) => l.id === caret.id);
  const line = lines[index];
  if (!line) return { lines, caret };

  if (line.type !== "text") {
    const next = [...lines];
    next[index] = withType(line, line.type === target ? "text" : target);
    return joined(next, caret);
  }

  const rows = line.value.split("\n");
  const rowAt = (offset: number) =>
    line.value.slice(0, offset).split("\n").length - 1;
  const from = rowAt(caret.start);
  const to = rowAt(caret.end);
  const before = rows.slice(0, from);
  const after = rows.slice(to + 1);
  const picked = rows.slice(from, to + 1);
  const filled = picked.filter((row) => row.trim());
  const converted = (filled.length ? filled : [""]).map((row) =>
    newLine(target, row),
  );
  // El texto de antes conserva el id; si no hay, lo hereda la primera línea convertida
  if (!before.length) converted[0] = { ...converted[0], id: line.id };

  const last = converted[converted.length - 1];
  const rowStart = before.length ? before.join("\n").length + 1 : 0;
  const offset =
    from === to
      ? Math.min(caret.start - rowStart, last.value.length)
      : last.value.length;

  return {
    lines: [
      ...lines.slice(0, index),
      ...(before.length ? [{ ...line, value: before.join("\n") }] : []),
      ...converted,
      ...(after.length ? [newLine("text", after.join("\n"))] : []),
      ...lines.slice(index + 1),
    ],
    caret: caretAt(last.id, offset),
  };
}

/** Deja el cursor al final de la nota, en un texto; con `blankRow`, en un renglón vacío. */
export function caretAtEnd(lines: NoteLine[], blankRow = false): Edit {
  const last = lines[lines.length - 1];
  if (last?.type !== "text") {
    const line = newLine("text");
    return { lines: [...lines, line], caret: caretAt(line.id, 0) };
  }
  if (!blankRow || !last.value || last.value.endsWith("\n")) {
    return { lines, caret: caretAt(last.id, last.value.length) };
  }
  const value = `${last.value}\n`;
  return {
    lines: [...lines.slice(0, -1), { ...last, value }],
    caret: caretAt(last.id, value.length),
  };
}

// --- Mezcla de cambios de varias personas ---

// Tramo que cambia entre dos textos, quitando lo que tienen igual al principio y al final
function changedRange(from: string, to: string) {
  const max = Math.min(from.length, to.length);
  let start = 0;
  while (start < max && from[start] === to[start]) start += 1;
  let endFrom = from.length;
  let endTo = to.length;
  while (
    endFrom > start &&
    endTo > start &&
    from[endFrom - 1] === to[endTo - 1]
  ) {
    endFrom -= 1;
    endTo -= 1;
  }
  return { start, end: endFrom, endTo, text: to.slice(start, endTo) };
}

/** Aplica a la vez los dos cambios sobre el mismo texto. Si chocan, manda el de este móvil. */
export function mergeText(base: string, local: string, remote: string): string {
  if (local === remote || remote === base) return local;
  if (local === base) return remote;

  const a = changedRange(base, local);
  const b = changedRange(base, remote);
  if (a.start === b.start && a.end === b.end) {
    if (a.text.startsWith(b.text)) return local;
    if (b.text.startsWith(a.text)) return remote;
  }
  const apply = (first: typeof a, second: typeof a) =>
    base.slice(0, first.start) +
    first.text +
    base.slice(first.end, second.start) +
    second.text +
    base.slice(second.end);
  if (a.end <= b.start) return apply(a, b);
  if (b.end <= a.start) return apply(b, a);
  return local;
}

/** Dónde queda el cursor cuando el texto cambia desde fuera. */
export function shiftOffset(before: string, after: string, offset: number) {
  const change = changedRange(before, after);
  if (offset <= change.start) return offset;
  if (offset >= change.end) return offset + change.endTo - change.end;
  return Math.min(offset, change.endTo);
}

/**
 * Mezcla a tres bandas: `base` es lo último guardado en común. Cada línea se trata por
 * separado, y una que alguien ha tocado no desaparece porque otro la borre.
 */
export function mergeDocs(
  base: NoteDoc,
  local: NoteDoc,
  remote: NoteDoc,
): NoteDoc {
  const baseById = new Map(base.lines.map((l) => [l.id, l]));
  const localById = new Map(local.lines.map((l) => [l.id, l]));
  const remoteIds = new Set(remote.lines.map((l) => l.id));
  const out: NoteLine[] = [];

  for (const theirs of remote.lines) {
    const ours = localById.get(theirs.id);
    const common = baseById.get(theirs.id);
    if (!ours) {
      if (!common || !sameLine(common, theirs)) out.push(theirs);
      continue;
    }
    if (!common) {
      out.push(ours);
      continue;
    }
    const value = mergeText(common.value, ours.value, theirs.value);
    // Solo el texto puede tener varios renglones
    const type = value.includes("\n")
      ? "text"
      : ours.type !== common.type
        ? ours.type
        : theirs.type;
    const checked =
      !!ours.checked !== !!common.checked ? ours.checked : theirs.checked;
    out.push(
      withType(
        {
          id: ours.id,
          type,
          value,
          checked,
        },
        type,
      ),
    );
  }

  local.lines.forEach((ours, index) => {
    if (remoteIds.has(ours.id)) return;
    const common = baseById.get(ours.id);
    if (common && sameLine(common, ours)) return;
    // Va detrás de la línea que tenía encima
    let at = 0;
    for (let i = index - 1; i >= 0 && at === 0; i -= 1) {
      at = out.findIndex((l) => l.id === local.lines[i].id) + 1;
    }
    out.splice(at, 0, ours);
  });

  return {
    title: mergeText(base.title, local.title, remote.title),
    lines: joinTexts(out).lines,
  };
}
