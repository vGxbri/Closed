/**
 * Texto con formato del Bloc
 * El texto va aparte de sus marcas (negrita, color, imágenes…), que dicen de qué letra a qué
 * letra llegan. Para cortarlo, unirlo o mezclarlo se pasa a celdas: cada letra con su formato.
 */

import type { NoteMark } from "@/types/database";

/** Una imagen ocupa una letra dentro del texto. */
export const IMAGE_CHAR = "\uFFFC";

export interface RichText {
  value: string;
  marks?: NoteMark[];
}

/** Formato de una letra. */
export interface CharStyle {
  b?: true;
  i?: true;
  u?: true;
  s?: true;
  color?: string;
  bg?: string;
  a?: string;
  img?: string;
}

/** Una letra seguida de su formato: dos celdas iguales se ven iguales. */
export type Cell = string;

const ORDER = ["b", "i", "u", "s", "color", "bg", "a", "img"] as const;
const FLAGS = new Set<string>(["b", "i", "u", "s"]);

const styleKey = (style: CharStyle) =>
  ORDER.filter((type) => style[type])
    .map((type) => (FLAGS.has(type) ? type : `${type}=${style[type]}`))
    .join("\n");

const parseKey = (key: string): CharStyle => {
  const style: Record<string, string | true> = {};
  for (const part of key ? key.split("\n") : []) {
    const at = part.indexOf("=");
    if (at < 0) style[part] = true;
    else style[part.slice(0, at)] = part.slice(at + 1);
  }
  return style as CharStyle;
};

export function makeCell(char: string, style: CharStyle): Cell {
  if (char === "\n") return char;
  // A una imagen no le afecta el formato del texto
  if (char === IMAGE_CHAR) return char + styleKey({ img: style.img });
  return char + styleKey({ ...style, img: undefined });
}

export const cellChar = (cell: Cell) => cell[0];
export const cellKey = (cell: Cell) => cell.slice(1);
export const cellStyle = (cell: Cell) => parseKey(cellKey(cell));

export function toCells({ value, marks }: RichText): Cell[] {
  if (!marks?.length) return value.split("");
  const styles: CharStyle[] = Array.from(value, () => ({}));
  // Array.from junta los emojis: hace falta un hueco por cada unidad del texto
  while (styles.length < value.length) styles.push({});
  for (const mark of marks) {
    const end = Math.min(mark.end, value.length);
    for (let i = Math.max(0, mark.start); i < end; i += 1) {
      (styles[i] as Record<string, unknown>)[mark.type] = FLAGS.has(mark.type)
        ? true
        : mark.value;
    }
  }
  return value.split("").map((char, i) => makeCell(char, styles[i]));
}

/** Las marcas salen siempre en el mismo orden, para poder compararlas. */
export function fromCells(cells: Cell[]): RichText {
  const value = cells.map(cellChar).join("");
  if (cells.every((cell) => cell.length === 1)) return { value };

  const marks: NoteMark[] = [];
  const open = new Map<string, NoteMark>();
  cells.forEach((cell, i) => {
    const key = cellKey(cell);
    const parts = key ? key.split("\n") : [];
    for (const part of [...open.keys()]) {
      if (!parts.includes(part)) open.delete(part);
    }
    for (const part of parts) {
      const current = open.get(part);
      if (current && !part.startsWith("img=")) {
        current.end = i + 1;
        continue;
      }
      const at = part.indexOf("=");
      const mark: NoteMark =
        at < 0
          ? { type: part as NoteMark["type"], start: i, end: i + 1 }
          : {
              type: part.slice(0, at) as NoteMark["type"],
              start: i,
              end: i + 1,
              value: part.slice(at + 1),
            };
      marks.push(mark);
      open.set(part, mark);
    }
  });
  return { value, marks };
}

export const sameRich = (a: RichText, b: RichText) => {
  if (a.value !== b.value) return false;
  if (!a.marks?.length && !b.marks?.length) return true;
  const other = toCells(b);
  return toCells(a).every((cell, i) => cell === other[i]);
};

export const joinRich = (a: RichText, b: RichText): RichText => {
  const value = `${a.value}\n${b.value}`;
  if (!a.marks?.length && !b.marks?.length) return { value };
  const shift = a.value.length + 1;
  return {
    value,
    marks: [
      ...(a.marks ?? []),
      ...(b.marks ?? []).map((mark) => ({
        ...mark,
        start: mark.start + shift,
        end: mark.end + shift,
      })),
    ],
  };
};

/** Un texto por renglón. */
export function splitRows({ value, marks }: RichText): RichText[] {
  if (!marks?.length) return value.split("\n").map((row) => ({ value: row }));
  const rows: Cell[][] = [[]];
  for (const cell of toCells({ value, marks })) {
    if (cell === "\n") rows.push([]);
    else rows[rows.length - 1].push(cell);
  }
  return rows.map(fromCells);
}

/** El texto sin el hueco que ocupan las imágenes. */
export const withoutImages = (value: string) =>
  value.split(IMAGE_CHAR).join("");

// --- Mezcla ---

// Tramo que cambia entre dos textos, quitando lo que tienen igual al principio y al final
export function changedRange<T>(from: ArrayLike<T>, to: ArrayLike<T>) {
  const max = Math.min(from.length, to.length);
  let start = 0;
  while (start < max && from[start] === to[start]) start += 1;
  let end = from.length;
  let endTo = to.length;
  while (end > start && endTo > start && from[end - 1] === to[endTo - 1]) {
    end -= 1;
    endTo -= 1;
  }
  return { start, end, endTo };
}

const startsWith = (text: Cell[], prefix: Cell[]) =>
  prefix.length <= text.length && prefix.every((cell, i) => cell === text[i]);

function mergeCells(base: Cell[], local: Cell[], remote: Cell[]): Cell[] {
  const a = changedRange(base, local);
  const b = changedRange(base, remote);
  const ours = local.slice(a.start, a.endTo);
  const theirs = remote.slice(b.start, b.endTo);
  if (a.start === b.start && a.end === b.end) {
    if (startsWith(ours, theirs)) return local;
    if (startsWith(theirs, ours)) return remote;
  }
  if (a.end <= b.start) {
    return [
      ...base.slice(0, a.start),
      ...ours,
      ...base.slice(a.end, b.start),
      ...theirs,
      ...base.slice(b.end),
    ];
  }
  if (b.end <= a.start) {
    return [
      ...base.slice(0, b.start),
      ...theirs,
      ...base.slice(b.end, a.start),
      ...ours,
      ...base.slice(a.end),
    ];
  }
  return local;
}

/**
 * Aplica a la vez los dos cambios sobre el mismo texto, sean de letras o de formato. Si
 * chocan, manda el de este móvil.
 */
export function mergeRich(
  base: RichText,
  local: RichText,
  remote: RichText,
): RichText {
  if (sameRich(local, remote) || sameRich(remote, base)) return local;
  if (sameRich(local, base)) return remote;
  return fromCells(mergeCells(toCells(base), toCells(local), toCells(remote)));
}
