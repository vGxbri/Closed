/**
 * Puente entre una nota y el campo nativo del editor
 * El campo trabaja con HTML: el título es la primera línea (h1) y los subtítulos van de h2 a h4.
 * Aquí se convierte en los dos sentidos y se reconoce qué línea es cada una, porque el HTML no
 * lleva ids. Sin React: son funciones puras.
 */

import {
  Caret,
  genLineId,
  HeadingLevel,
  joinTexts,
  LineContent,
  makeLine,
  NoteDoc,
  NoteLine,
  NoteLineType,
  sameDoc,
  sameLine,
} from "@/lib/noteDocument";
import {
  Cell,
  cellChar,
  cellKey,
  cellStyle,
  changedRange,
  CharStyle,
  fromCells,
  IMAGE_CHAR,
  makeCell,
  splitRows,
  toCells,
} from "@/lib/richText";

export type NoteTint = "color" | "bg";

/** Lo que depende del móvil: cómo se ve cada color y dónde está y cuánto ocupa una imagen. */
export interface NoteHtmlTheme {
  hexOf: (tint: NoteTint, name: string) => string | undefined;
  nameOf: (tint: NoteTint, hex: string) => string | undefined;
  /** Dentro de una lista o una cita hay menos ancho. */
  imageOf: (
    path: string,
    isIndented: boolean,
  ) => { src: string; width: number; height: number };
  pathOf: (src: string) => string | undefined;
  /** Cómo se escribe un renglón vacío al final: Android quita los que no llevan nada. */
  blankEnd: string;
}

export interface ParsedHtml {
  rows: LineContent[];
  /** Falso si trae algo que la nota no guarda (letras pegadas de otro tamaño, tablas…). */
  isClean: boolean;
}

// --- Enlaces ---

const URL_PATTERN = "(?:https?:\\/\\/|www\\.)[^\\s\\uFFFC]+\\.[^\\s\\uFFFC]+";
/** Lo que el campo convierte solo en enlace mientras se escribe. */
export const LINK_REGEX = new RegExp(`^${URL_PATTERN}$`, "i");

/** El enlace que hay en esa letra del campo, escrito tal cual o puesto sobre un texto. */
export function linkAt(doc: NoteDoc, offset: number): string | null {
  let start = doc.title.length + 1;
  for (const line of doc.lines) {
    const at = offset - start;
    if (at < 0) return null;
    if (at <= line.value.length) {
      if (line.marks) {
        const mark = line.marks.find(
          ({ type, start: from, end }) =>
            type === "a" && from <= at && at <= end,
        );
        if (mark?.value) return mark.value;
      }
      const before = /[^\s\uFFFC]*$/.exec(line.value.slice(0, at))![0];
      const after = /^[^\s\uFFFC]*/.exec(line.value.slice(at))![0];
      const word = before + after;
      return LINK_REGEX.test(word) ? word : null;
    }
    start += line.value.length + 1;
  }
  return null;
}

// Los enlaces escritos tal cual no se guardan: se reconocen otra vez al pintar la nota
function withLinks(cells: Cell[]): Cell[] {
  const text = cells.map(cellChar).join("");
  if (!/https?:|www\./i.test(text)) return cells;
  const out = [...cells];
  for (const { 0: word, index } of text.matchAll(/[^\s\uFFFC]+/g)) {
    if (!LINK_REGEX.test(word)) continue;
    const end = index + word.length;
    if (out.slice(index, end).some((cell) => cellStyle(cell).a)) continue;
    for (let i = index; i < end; i += 1) {
      out[i] = makeCell(cellChar(out[i]), { ...cellStyle(out[i]), a: word });
    }
  }
  return out;
}

function withoutPlainLinks(cells: Cell[]): Cell[] {
  const out = [...cells];
  let i = 0;
  while (i < out.length) {
    const href = cellStyle(out[i]).a;
    let end = i + 1;
    while (href && end < out.length && cellStyle(out[end]).a === href) end += 1;
    if (href && cells.slice(i, end).map(cellChar).join("") === href) {
      for (let j = i; j < end; j += 1) {
        const style = cellStyle(out[j]);
        delete style.a;
        out[j] = makeCell(cellChar(out[j]), style);
      }
    }
    i = end;
  }
  return out;
}

// --- De la nota al campo ---

const escapeText = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const escapeAttribute = (text: string) =>
  escapeText(text).replace(/"/g, "&quot;");

/** Renglones del cuerpo, uno por línea visible. */
const rowsOf = (lines: NoteLine[]): LineContent[] =>
  lines.flatMap((line): LineContent[] =>
    line.type === "text"
      ? splitRows(line).map((row) => ({ type: "text", ...row }))
      : [line],
  );

function wrapStyle(html: string, style: CharStyle, theme: NoteHtmlTheme) {
  let out = html;
  if (style.s) out = `<s>${out}</s>`;
  if (style.u) out = `<u>${out}</u>`;
  if (style.i) out = `<i>${out}</i>`;
  if (style.b) out = `<b>${out}</b>`;
  if (style.a) out = `<a href="${escapeAttribute(style.a)}">${out}</a>`;
  const color = style.color && theme.hexOf("color", style.color);
  const bg = style.bg && theme.hexOf("bg", style.bg);
  const css = [color && `color: ${color};`, bg && `background-color: ${bg};`]
    .filter(Boolean)
    .join(" ");
  return css ? `<span style="${css}">${out}</span>` : out;
}

function rowHtml(row: LineContent, theme: NoteHtmlTheme): string {
  const cells = withLinks(toCells(row));
  const isIndented = !!CONTAINERS[row.type];
  // Los espacios seguidos, o en los extremos, se pierden al leer HTML
  const chars = cells.map((cell, i) => {
    const char = cellChar(cell);
    if (char !== " ") return escapeText(char);
    const next = cells[i + 1];
    const isLost = i === 0 || !next || cellChar(next) === " ";
    return isLost ? "&nbsp;" : char;
  });

  let html = "";
  let start = 0;
  while (start < cells.length) {
    const key = cellKey(cells[start]);
    const style = cellStyle(cells[start]);
    if (cellChar(cells[start]) === IMAGE_CHAR) {
      const image = style.img && theme.imageOf(style.img, isIndented);
      if (image) {
        html += `<img src="${escapeAttribute(image.src)}" width="${image.width}" height="${image.height}"/>`;
      }
      start += 1;
      continue;
    }
    let end = start + 1;
    while (
      end < cells.length &&
      cellKey(cells[end]) === key &&
      cellChar(cells[end]) !== IMAGE_CHAR
    ) {
      end += 1;
    }
    html += wrapStyle(chars.slice(start, end).join(""), style, theme);
    start = end;
  }
  return html;
}

const CONTAINERS: Partial<Record<NoteLineType, [string, string]>> = {
  check: ['<ul data-type="checkbox">', "</ul>"],
  bullet: ["<ul>", "</ul>"],
  number: ["<ol>", "</ol>"],
  quote: ["<blockquote>", "</blockquote>"],
};

export function toHtml(doc: NoteDoc, theme: NoteHtmlTheme): string {
  const title = rowHtml({ type: "text", value: doc.title }, theme);
  const out = [title ? `<h1>${title}</h1>` : "<br>"];
  let open: NoteLineType | null = null;
  const close = () => {
    if (open) out.push(CONTAINERS[open]![1]);
    open = null;
  };

  for (const row of rowsOf(doc.lines)) {
    if (row.type !== open) {
      close();
      if (CONTAINERS[row.type]) {
        out.push(CONTAINERS[row.type]![0]);
        open = row.type;
      }
    }
    const html = rowHtml(row, theme);
    if (row.type === "check") {
      out.push(row.checked ? `<li checked>${html}</li>` : `<li>${html}</li>`);
    } else if (row.type === "bullet" || row.type === "number") {
      out.push(`<li>${html}</li>`);
    } else if (!html) {
      out.push("<br>");
    } else if (row.type === "heading") {
      const tag = `h${(row.level ?? 2) + 1}`;
      out.push(`<${tag}>${html}</${tag}>`);
    } else {
      out.push(`<p>${html}</p>`);
    }
  }
  if (!open && out.length > 1 && out[out.length - 1] === "<br>") {
    out[out.length - 1] = theme.blankEnd;
  }
  close();
  return `<html>${out.join("")}</html>`;
}

// --- Del campo a la nota ---

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

const unescapeHtml = (text: string) =>
  text
    .replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (match, code: string) => {
      if (code[0] !== "#") return ENTITIES[code.toLowerCase()] ?? match;
      const point = /^#x/i.test(code)
        ? parseInt(code.slice(2), 16)
        : parseInt(code.slice(1), 10);
      return point <= 0x10ffff ? String.fromCodePoint(point) : match;
    })
    // Marcas internas del campo y espacios duros de rowHtml
    .replace(/[\u200B\uFFFC]/g, "")
    .replace(/\u00A0/g, " ");

const BLOCK = /^(p|h[1-6]|li)$/;
const FLAG_TAGS: Record<string, "b" | "i" | "u" | "s"> = {
  b: "b",
  strong: "b",
  i: "i",
  em: "i",
  u: "u",
  s: "s",
  strike: "s",
  del: "s",
};

const attribute = (attributes: string, name: string) => {
  const match = new RegExp(`\\s${name}="([^"]*)"`, "i").exec(attributes);
  return match ? unescapeHtml(match[1]) : undefined;
};

const cssColor = (css: string, property: string) =>
  new RegExp(`(?:^|;)\\s*${property}\\s*:\\s*(#[\\da-f]{6})`, "i").exec(
    css,
  )?.[1];

export function parseHtml(html: string, theme: NoteHtmlTheme): ParsedHtml {
  const rows: LineContent[] = [];
  let isClean = true;
  let container: NoteLineType | null = null;
  let open: { tag: string; cells: Cell[]; checked: boolean } | null = null;
  // Formatos abiertos, del de fuera al de dentro
  let styles: { tag: string; style: CharStyle }[] = [];

  const push = (tag: string, cells: Cell[], checked = false) => {
    // El título es siempre el primer renglón, venga como venga, y va sin formato
    if (rows.length === 0) {
      const images = cells.filter((cell) => cellChar(cell) === IMAGE_CHAR);
      const text = cells.filter((cell) => cellChar(cell) !== IMAGE_CHAR);
      const { value, marks } = fromCells(withoutPlainLinks(text));
      if (marks || images.length || (value && tag !== "h1")) isClean = false;
      rows.push({ type: "text", value });
      if (images.length) rows.push({ type: "text", ...fromCells(images) });
      return;
    }
    const rich = fromCells(withoutPlainLinks(cells));
    if (tag === "li") {
      rows.push({ type: container ?? "bullet", ...rich, checked });
      return;
    }
    const heading = /^h([1-6])$/.exec(tag);
    if (heading) {
      const level = Number(heading[1]) - 1;
      if (level < 1 || level > 3) isClean = false;
      // Un subtítulo sin texto no se guarda: el campo no lo distingue de un renglón vacío
      if (rich.value) {
        const fixed = Math.min(3, Math.max(1, level)) as HeadingLevel;
        rows.push({ type: "heading", ...rich, level: fixed });
        return;
      }
    }
    rows.push({ type: container === "quote" ? "quote" : "text", ...rich });
  };
  const finish = () => {
    if (open) push(open.tag, open.cells, open.checked);
    open = null;
  };
  const current = (): CharStyle =>
    Object.assign({}, ...styles.map(({ style }) => style));

  const openStyle = (tag: string, attributes: string) => {
    const style: CharStyle = {};
    if (FLAG_TAGS[tag]) {
      style[FLAG_TAGS[tag]] = true;
    } else if (tag === "a") {
      const href = attribute(attributes, "href");
      if (href) style.a = href;
    } else {
      const css = attribute(attributes, "style") ?? "";
      for (const [tint, property] of [
        ["color", "color"],
        ["bg", "background-color"],
      ] as const) {
        const hex = cssColor(css, property);
        const name = hex && theme.nameOf(tint, hex);
        if (name) style[tint] = name;
        else if (css.includes(property) && (hex || tint === "bg")) {
          isClean = false;
        }
      }
      if (/font-|text-align/.test(css)) isClean = false;
    }
    styles.push({ tag, style });
  };

  for (const [token] of html.matchAll(/<[^>]*>|[^<]+/g)) {
    const match = /^<(\/?)([a-z]+[1-6]?)([^>]*)>$/i.exec(token);
    if (!match) {
      const text = token.replace(/[\r\n]+/g, " ");
      if (!open) {
        if (!text.trim()) continue;
        open = { tag: "p", cells: [], checked: false };
        isClean = false;
      }
      const style = current();
      open.cells.push(
        ...unescapeHtml(text)
          .split("")
          .map((char) => makeCell(char, style)),
      );
      continue;
    }
    const tag = match[2].toLowerCase();
    const isClosing = !!match[1];
    if (tag === "br") {
      if (open) {
        push(open.tag, open.cells, open.checked);
        open.cells = [];
        isClean = false;
      } else {
        push("br", []);
      }
    } else if (BLOCK.test(tag)) {
      finish();
      styles = [];
      if (/text-align/.test(match[3])) isClean = false;
      if (!isClosing) {
        open = { tag, cells: [], checked: /\schecked\b/.test(match[3]) };
      }
    } else if (/^(ul|ol|blockquote)$/.test(tag)) {
      finish();
      if (isClosing) container = null;
      else if (tag === "ol") container = "number";
      else if (tag === "blockquote") container = "quote";
      else container = /checkbox/.test(match[3]) ? "check" : "bullet";
    } else if (tag === "img") {
      const src = attribute(match[3], "src");
      const path = src && theme.pathOf(src);
      if (!path) {
        isClean = false;
        continue;
      }
      if (!open) open = { tag: "p", cells: [], checked: false };
      open.cells.push(makeCell(IMAGE_CHAR, { img: path }));
    } else if (FLAG_TAGS[tag] || tag === "a" || tag === "span") {
      if (!isClosing) {
        openStyle(tag, match[3]);
      } else {
        const at = styles.map((style) => style.tag).lastIndexOf(tag);
        if (at >= 0) styles.splice(at, 1);
      }
    } else if (tag !== "html") {
      isClean = false;
    }
  }
  finish();
  return { rows, isClean };
}

const commonEdges = (a: string, b: string) => {
  const { start, end } = changedRange(a, b);
  return start + a.length - end;
};

/** Pone a los renglones del campo los ids de la nota anterior, emparejándolos por parecido. */
export function docFromRows(previous: NoteDoc, rows: LineContent[]): NoteDoc {
  const [title, ...body] = rows;
  const next = joinTexts(body.map((row) => makeLine("", row)));
  const old = previous.lines;
  const ids: (string | undefined)[] = new Array(next.length);

  let start = 0;
  while (
    start < old.length &&
    start < next.length &&
    sameLine(old[start], next[start])
  ) {
    ids[start] = old[start].id;
    start += 1;
  }
  let oldEnd = old.length;
  let nextEnd = next.length;
  while (
    oldEnd > start &&
    nextEnd > start &&
    sameLine(old[oldEnd - 1], next[nextEnd - 1])
  ) {
    oldEnd -= 1;
    nextEnd -= 1;
    ids[nextEnd] = old[oldEnd].id;
  }

  if (oldEnd - start === nextEnd - start) {
    for (let i = start; i < oldEnd; i += 1) ids[i] = old[i].id;
  } else {
    let from = start;
    for (let i = start; i < oldEnd && from < nextEnd; i += 1) {
      let best = -1;
      let bestScore = 0;
      for (let j = from; j < nextEnd; j += 1) {
        const score = sameLine(old[i], next[j])
          ? Infinity
          : commonEdges(old[i].value, next[j].value) * 2 +
            (old[i].type === next[j].type ? 1 : 0);
        if (score > bestScore) {
          best = j;
          bestScore = score;
        }
      }
      if (best < 0) continue;
      ids[best] = old[i].id;
      from = best + 1;
    }
  }

  return {
    title: title?.value ?? "",
    lines: next.map((line, i) => makeLine(ids[i] ?? genLineId(), line)),
  };
}

// --- Comparar y colocar el cursor ---

/** Todo el texto tal como lo numera el campo: título y renglones separados por saltos. */
export const flatText = (doc: NoteDoc) =>
  [doc.title, ...doc.lines.map((line) => line.value)].join("\n");

// El campo no distingue los espacios duros ni conserva los renglones vacíos del final
const comparable = (doc: NoteDoc): NoteDoc => {
  const lines = doc.lines.map((line) =>
    makeLine("", {
      ...line,
      ...(/[\u00A0\u200B]/.test(line.value)
        ? fromCells(
            toCells(line)
              .filter((cell) => cellChar(cell) !== "\u200B")
              .map((cell) => cell.replace("\u00A0", " ")),
          )
        : {}),
    }),
  );
  const last = lines[lines.length - 1];
  if (last?.type === "text") {
    last.value = last.value.replace(/\n+$/, "");
    if (!last.value) lines.pop();
  }
  return { title: doc.title.replace(/\u00A0/g, " "), lines };
};

/** Si las dos notas se ven igual en el campo. */
export const looksSame = (a: NoteDoc, b: NoteDoc) =>
  a === b || sameDoc(comparable(a), comparable(b));

/** Cuánto cambia el texto entre dos notas. */
export const textDistance = (a: NoteDoc, b: NoteDoc) => {
  const from = flatText(a);
  const to = flatText(b);
  return Math.max(from.length, to.length) - commonEdges(from, to);
};

/** Posición en el campo de un cursor dentro de una línea. */
export function flatOffset(doc: NoteDoc, caret: Caret): number {
  let offset = doc.title.length + 1;
  for (const line of doc.lines) {
    if (line.id === caret.id) return offset + caret.offset;
    offset += line.value.length + 1;
  }
  return offset - 1;
}

/** El cursor en la nota, dentro de su línea, o null si está en el título. */
export function caretFrom(doc: NoteDoc, offset: number): Caret | null {
  let start = doc.title.length + 1;
  if (offset < start) return null;
  for (const line of doc.lines) {
    if (offset <= start + line.value.length) {
      return { id: line.id, offset: offset - start };
    }
    start += line.value.length + 1;
  }
  return null;
}
