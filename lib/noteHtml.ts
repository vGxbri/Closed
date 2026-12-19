/**
 * Puente entre una nota y el campo nativo del editor
 * El campo trabaja con HTML: el título es la primera línea (h1), los subtítulos son h2 y las
 * casillas, una lista. Aquí se convierte en los dos sentidos y se reconoce qué línea es cada una,
 * porque el HTML no lleva ids. Sin React: son funciones puras.
 */

import {
  Caret,
  genLineId,
  joinTexts,
  NoteDoc,
  NoteLine,
  NoteLineType,
  sameDoc,
} from "@/lib/noteDocument";

interface Row {
  type: NoteLineType;
  value: string;
  checked?: boolean;
}

export interface ParsedHtml {
  rows: Row[];
  /** Falso si trae algo que la nota no guarda (negritas pegadas, título fuera de sitio…). */
  isClean: boolean;
}

// --- De la nota al campo ---

const escapeHtml = (text: string) =>
  text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    // Los espacios seguidos, o en los extremos, se pierden al leer HTML
    .replace(/^ | $| (?= )/g, "&nbsp;");

/** Renglones del cuerpo, uno por línea visible. */
const rowsOf = (lines: NoteLine[]): Row[] =>
  lines.flatMap((line): Row[] =>
    line.type === "text"
      ? line.value.split("\n").map((value) => ({ type: "text", value }))
      : [{ type: line.type, value: line.value, checked: !!line.checked }],
  );

export function toHtml(doc: NoteDoc): string {
  const out = [doc.title ? `<h1>${escapeHtml(doc.title)}</h1>` : "<br>"];
  let inList = false;
  for (const row of rowsOf(doc.lines)) {
    if ((row.type === "check") !== inList) {
      out.push(inList ? "</ul>" : '<ul data-type="checkbox">');
      inList = !inList;
    }
    const text = escapeHtml(row.value);
    if (row.type === "check") {
      out.push(row.checked ? `<li checked>${text}</li>` : `<li>${text}</li>`);
    } else if (!text) {
      out.push("<br>");
    } else {
      out.push(row.type === "heading" ? `<h2>${text}</h2>` : `<p>${text}</p>`);
    }
  }
  if (inList) out.push("</ul>");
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
    // Marcas internas del campo y espacios duros de escapeHtml
    .replace(/\u200B/g, "")
    .replace(/\u00A0/g, " ");

const BLOCK = /^(p|h[1-6]|li)$/;
const LAYOUT = /^(html|ul)$/;

export function parseHtml(html: string): ParsedHtml {
  const rows: Row[] = [];
  let isClean = true;
  let open: { tag: string; text: string; checked: boolean } | null = null;

  const push = (tag: string, text: string, checked = false) => {
    // El título es siempre el primer renglón, venga como venga
    const isHeading = /^h[2-6]$/.test(tag) || (tag === "h1" && rows.length > 0);
    if (rows.length === 0 ? !!text && tag !== "h1" : /^h[13-6]$/.test(tag)) {
      isClean = false;
    }
    const value = unescapeHtml(text);
    if (tag === "li") rows.push({ type: "check", value, checked });
    else rows.push({ type: isHeading && value ? "heading" : "text", value });
  };

  for (const [token] of html.matchAll(/<[^>]*>|[^<]+/g)) {
    const match = /^<(\/?)([a-z]+[1-6]?)([^>]*)>$/i.exec(token);
    if (!match) {
      if (open) open.text += token.replace(/[\r\n]+/g, " ");
      else if (token.trim()) {
        push("p", token.trim());
        isClean = false;
      }
      continue;
    }
    const tag = match[2].toLowerCase();
    const isClosing = !!match[1];
    if (tag === "br") {
      if (open) {
        push(open.tag, open.text, open.checked);
        open.text = "";
        isClean = false;
      } else {
        push("br", "");
      }
    } else if (BLOCK.test(tag)) {
      if (open) push(open.tag, open.text, open.checked);
      open = isClosing
        ? null
        : { tag, text: "", checked: /\schecked\b/.test(match[3]) };
    } else if (!LAYOUT.test(tag)) {
      isClean = false;
    }
  }
  if (open) push(open.tag, open.text, open.checked);
  return { rows, isClean };
}

const commonEdges = (a: string, b: string) => {
  const max = Math.min(a.length, b.length);
  let start = 0;
  while (start < max && a[start] === b[start]) start += 1;
  let end = 0;
  while (end < max - start && a[a.length - 1 - end] === b[b.length - 1 - end]) {
    end += 1;
  }
  return start + end;
};

const sameRow = (a: Row, b: Row) =>
  a.type === b.type && a.value === b.value && !!a.checked === !!b.checked;

/** Pone a los renglones del campo los ids de la nota anterior, emparejándolos por parecido. */
export function docFromRows(previous: NoteDoc, rows: Row[]): NoteDoc {
  const [title, ...body] = rows;
  const next = joinTexts(body.map((row) => ({ ...row, id: "" }))).lines;
  const old = previous.lines;
  const ids: (string | undefined)[] = new Array(next.length);

  let start = 0;
  while (
    start < old.length &&
    start < next.length &&
    sameRow(old[start], next[start])
  ) {
    ids[start] = old[start].id;
    start += 1;
  }
  let oldEnd = old.length;
  let nextEnd = next.length;
  while (
    oldEnd > start &&
    nextEnd > start &&
    sameRow(old[oldEnd - 1], next[nextEnd - 1])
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
        const score = sameRow(old[i], next[j])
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
    lines: next.map((line, i): NoteLine => {
      const id = ids[i] ?? genLineId();
      return line.type === "check"
        ? { id, type: "check", value: line.value, checked: !!line.checked }
        : { id, type: line.type, value: line.value };
    }),
  };
}

// --- Comparar y colocar el cursor ---

/** Todo el texto tal como lo numera el campo: título y renglones separados por saltos. */
export const flatText = (doc: NoteDoc) =>
  [doc.title, ...doc.lines.map((line) => line.value)].join("\n");

// El campo no distingue los espacios duros ni conserva los renglones vacíos del final
const comparable = (doc: NoteDoc): NoteDoc => {
  const lines = doc.lines.map((line) => ({
    ...line,
    id: "",
    value: line.value.replace(/[\u00A0]/g, " ").replace(/\u200B/g, ""),
  }));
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
    if (line.id === caret.id) return offset + caret.start;
    offset += line.value.length + 1;
  }
  return offset - 1;
}
