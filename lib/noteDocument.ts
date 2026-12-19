/**
 * Documento de una nota
 * El editor trabaja con líneas (texto seguido, subtítulos, citas y elementos de lista) y en la
 * base de datos siguen los bloques de siempre. Aquí están la conversión y la mezcla de cambios
 * cuando varias personas editan la misma nota. Sin React: son funciones puras.
 */

import {
  changedRange,
  fromCells,
  IMAGE_CHAR,
  joinRich,
  makeCell,
  mergeRich,
  RichText,
  sameRich,
  toCells,
  withoutImages,
} from "@/lib/richText";
import type { NoteBlock, NoteMark } from "@/types/database";

export type NoteLineType =
  "text" | "heading" | "check" | "bullet" | "number" | "quote";

export type HeadingLevel = 1 | 2 | 3;

/** Los subtítulos de antes de que hubiera niveles. */
const DEFAULT_LEVEL: HeadingLevel = 2;

/** Lo que es un renglón, sin saber cuál. */
export interface LineContent extends RichText {
  type: NoteLineType;
  checked?: boolean;
  level?: HeadingLevel;
}

/** El texto normal seguido va en una sola línea con saltos; todo lo demás, una por renglón. */
export interface NoteLine extends LineContent {
  id: string;
}

export interface NoteDoc {
  title: string;
  lines: NoteLine[];
}

/** Sitio del cursor dentro de una línea. */
export interface Caret {
  id: string;
  offset: number;
}

export const genLineId = () =>
  `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

/** La línea solo con los datos que le tocan a su tipo. */
export function makeLine(id: string, content: LineContent): NoteLine {
  const { type, value, marks, checked, level } = content;
  const line: NoteLine = { id, type, value };
  // Los subtítulos ya van en negrita y el campo no deja ponérsela
  const kept =
    type === "heading" ? marks?.filter((mark) => mark.type !== "b") : marks;
  if (kept?.length) line.marks = kept;
  if (type === "check") line.checked = !!checked;
  if (type === "heading") line.level = level ?? DEFAULT_LEVEL;
  return line;
}

// --- Conversión con los bloques guardados ---

const LINE_TYPES = new Set<string>(["heading", "bullet", "number", "quote"]);

export function fromBlocks(blocks: NoteBlock[]): NoteLine[] {
  const seen = new Set<string>();
  const lines: NoteLine[] = [];
  // Los ids tienen que ser únicos y salir iguales en todos los móviles
  const add = (line: NoteLine) => {
    let id = line.id;
    for (let n = 2; seen.has(id); n += 1) id = `${line.id}-${n}`;
    seen.add(id);
    lines.push(makeLine(id, line));
  };

  (blocks ?? []).forEach((block, index) => {
    const id = block.id || `b${index}`;
    if (block.type === "checklist") {
      (block.items ?? []).forEach((item, itemIndex) =>
        add({
          id: item.id || `${id}-i${itemIndex}`,
          type: "check",
          value: item.text ?? "",
          marks: item.marks,
          checked: !!item.checked,
        }),
      );
    } else {
      add({
        id,
        type: LINE_TYPES.has(block.type)
          ? (block.type as NoteLineType)
          : "text",
        value: block.value ?? "",
        marks: block.marks,
        level: block.level,
      });
    }
  });

  return joinTexts(lines);
}

const withMarks = (marks?: NoteMark[]) => (marks?.length ? { marks } : {});

export function toBlocks(lines: NoteLine[]): NoteBlock[] {
  const blocks: NoteBlock[] = [];
  for (const line of lines) {
    if (line.type !== "check") {
      blocks.push({
        id: line.id,
        type: line.type,
        value: line.value,
        ...(line.level ? { level: line.level } : {}),
        ...withMarks(line.marks),
      });
      continue;
    }
    const item = {
      id: line.id,
      text: line.value,
      checked: !!line.checked,
      ...withMarks(line.marks),
    };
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

export const sameLine = (a: LineContent, b: LineContent) =>
  a.type === b.type &&
  !!a.checked === !!b.checked &&
  a.level === b.level &&
  sameRich(a, b);

export const sameDoc = (a: NoteDoc, b: NoteDoc) =>
  a === b ||
  (a.title === b.title &&
    a.lines.length === b.lines.length &&
    a.lines.every((l, i) => l.id === b.lines[i].id && sameLine(l, b.lines[i])));

export const isEmptyDoc = (doc: NoteDoc) =>
  !doc.title.trim() && doc.lines.every((line) => !line.value.trim());

// --- Cambios de renglones ---

/** Une los textos seguidos en una sola línea, la primera. */
export function joinTexts(lines: NoteLine[]): NoteLine[] {
  const out: NoteLine[] = [];
  for (const line of lines) {
    const prev = out[out.length - 1];
    if (prev?.type === "text" && line.type === "text") {
      out[out.length - 1] = makeLine(prev.id, {
        type: "text",
        ...joinRich(prev, line),
      });
    } else {
      out.push(line);
    }
  }
  return out;
}

/** Añade a la nota un renglón vacío al final, si no lo hay ya, con el cursor en él. */
export function withBlankEnd(lines: NoteLine[]): {
  lines: NoteLine[];
  caret: Caret;
} {
  const last = lines[lines.length - 1];
  if (last?.type !== "text") {
    const line = makeLine(genLineId(), { type: "text", value: "" });
    return { lines: [...lines, line], caret: { id: line.id, offset: 0 } };
  }
  if (!last.value || last.value.endsWith("\n")) {
    return { lines, caret: { id: last.id, offset: last.value.length } };
  }
  const value = `${last.value}\n`;
  return {
    lines: [...lines.slice(0, -1), { ...last, value }],
    caret: { id: last.id, offset: value.length },
  };
}

/**
 * Intro en un renglón vacío de una cita sale de ella, como en las listas. Devuelve null si entre
 * las dos notas no ha pasado eso.
 */
export function leaveQuote(
  before: NoteLine[],
  after: NoteLine[],
): { lines: NoteLine[]; caret: Caret } | null {
  if (after.length !== before.length + 1) return null;
  const isBlankQuote = (line?: NoteLine) =>
    line?.type === "quote" && !line.value;
  const index = after.findIndex(
    (line, i) => isBlankQuote(line) && isBlankQuote(after[i + 1]),
  );
  if (index < 0 || !isBlankQuote(before[index])) return null;
  if (isBlankQuote(before[index + 1])) return null;
  const line = makeLine(after[index].id, { type: "text", value: "" });
  const lines = joinTexts([
    ...after.slice(0, index),
    line,
    ...after.slice(index + 2),
  ]);
  // Si debajo había texto se ha unido a este renglón, que sigue siendo el primero
  return { lines, caret: { id: line.id, offset: 0 } };
}

/**
 * Pone imágenes en renglones propios donde estaba el cursor, o al final de la nota, y lo deja en
 * el renglón de debajo.
 */
export function insertImages(
  lines: NoteLine[],
  paths: string[],
  at: Caret | null,
): { lines: NoteLine[]; caret: Caret } {
  const images = paths.flatMap((path, i) => [
    ...(i > 0 ? ["\n"] : []),
    makeCell(IMAGE_CHAR, { img: path }),
  ]);
  const found = at ? lines.findIndex((line) => line.id === at.id) : -1;
  const end = withBlankEnd(lines);
  const target = found >= 0 ? lines : end.lines;
  const index = found >= 0 ? found : target.length - 1;
  const line = target[index];

  if (line.type !== "text") {
    const added = makeLine(genLineId(), {
      type: "text",
      ...fromCells([...images, "\n"]),
    });
    return {
      lines: [...target.slice(0, index + 1), added, ...target.slice(index + 1)],
      caret: { id: added.id, offset: images.length + 1 },
    };
  }

  const cells = toCells(line);
  const offset = found >= 0 ? at!.offset : end.caret.offset;
  const before = cells.slice(0, offset);
  const after = cells.slice(offset);
  if (before.length > 0 && before[before.length - 1] !== "\n") {
    before.push("\n");
  }
  if (after[0] !== "\n") after.unshift("\n");
  const start = before.length + images.length;
  return {
    lines: target.map((l, i) =>
      i === index
        ? makeLine(line.id, {
            type: "text",
            ...fromCells([...before, ...images, ...after]),
          })
        : l,
    ),
    caret: { id: line.id, offset: start + 1 },
  };
}

/** La nota como texto sin formato, para compartirla. */
export function toPlainText({ title, lines }: NoteDoc): string {
  let count = 0;
  const rows = lines.map((line) => {
    count = line.type === "number" ? count + 1 : 0;
    const value = withoutImages(line.value);
    if (line.type === "check") return `${line.checked ? "☑" : "☐"} ${value}`;
    if (line.type === "bullet") return `• ${value}`;
    if (line.type === "number") return `${count}. ${value}`;
    if (line.type === "quote") return `> ${value}`;
    return value;
  });
  const body = rows.join("\n").trim();
  return [title.trim(), body].filter(Boolean).join("\n\n");
}

// --- Mezcla de cambios de varias personas ---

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
    const rich = mergeRich(common, ours, theirs);
    // Solo el texto puede tener varios renglones
    const type = rich.value.includes("\n")
      ? "text"
      : ours.type !== common.type
        ? ours.type
        : theirs.type;
    const checked =
      !!ours.checked !== !!common.checked ? ours.checked : theirs.checked;
    const level = ours.level !== common.level ? ours.level : theirs.level;
    out.push(makeLine(ours.id, { ...rich, type, checked, level }));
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
    title: mergeRich(
      { value: base.title },
      { value: local.title },
      { value: remote.title },
    ).value,
    lines: joinTexts(out),
  };
}
