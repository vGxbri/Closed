/**
 * Hoja de escritura del Bloc
 * Un único campo nativo con toda la nota, título incluido. El scroll, el cursor y el teclado los
 * lleva el propio sistema; aquí solo se traduce entre el campo y la nota, y se meten en el campo
 * los cambios que llegan de otras personas sin perder lo que se está escribiendo.
 */

import React, {
  Ref,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import {
  EnrichedTextInput,
  EnrichedTextInputInstance,
  OnChangeStateEvent,
  OnPasteImagesEvent,
  TextShortcut,
} from "react-native-enriched-html";
import { Text, useTheme } from "react-native-paper";

import {
  colorHex,
  colorName,
  createNoteLook,
  NoteColor,
} from "@/components/bloc/noteLook";
import { t } from "@/lib/i18n";
import {
  insertImages,
  isEmptyDoc,
  leaveQuote,
  mergeDocs,
  NoteDoc,
  shiftOffset,
  withBlankEnd,
} from "@/lib/noteDocument";
import {
  caretFrom,
  docFromRows,
  flatOffset,
  flatText,
  LINK_REGEX,
  linkAt,
  looksSame,
  NoteTint,
  parseHtml,
  textDistance,
  toHtml,
} from "@/lib/noteHtml";

// Para cambiar el texto del campo se espera a una pausa al escribir
const IDLE_DELAY = 500;
// Los avisos de texto, cursor y estilo llegan sueltos: se espera a tenerlos todos
const SETTLE_DELAY = 80;
// Si el campo no contesta al cambio es que ya lo tenía así
const ECHO_TIMEOUT = 1000;

const SIDE_PADDING = 24;
const TITLE_SIZE = 28;

export type NoteParagraph =
  "text" | "h1" | "h2" | "h3" | "quote" | "check" | "bullet" | "number";

export type NoteLetter = "bold" | "italic" | "underline" | "strike";

/** El formato que hay donde está el cursor. */
export interface NoteFormat {
  paragraph: NoteParagraph;
  isTitle: boolean;
  letters: Record<NoteLetter, boolean>;
  /** Los subtítulos ya van en negrita y no se les puede quitar. */
  isBoldBlocked: boolean;
  color?: NoteColor;
  highlight?: NoteColor;
  link: string | null;
}

export type PastedImage = OnPasteImagesEvent["images"][number];

export interface NoteInputHandle {
  /** La nota ha cambiado desde fuera: hay que pintarla en el campo. */
  refresh: () => void;
  setParagraph: (paragraph: NoteParagraph) => void;
  toggleLetter: (letter: NoteLetter) => void;
  setTint: (tint: NoteTint, color: NoteColor | null) => void;
  /** Pone imágenes ya subidas donde estaba el cursor. */
  addImages: (paths: string[]) => void;
}

// El h1 del campo es el título: los subtítulos empiezan en el h2
const TOGGLE_PARAGRAPH: Record<
  Exclude<NoteParagraph, "text">,
  (input: EnrichedTextInputInstance) => void
> = {
  h1: (input) => input.toggleH2(),
  h2: (input) => input.toggleH3(),
  h3: (input) => input.toggleH4(),
  quote: (input) => input.toggleBlockQuote(),
  check: (input) => input.toggleCheckboxList(false),
  bullet: (input) => input.toggleUnorderedList(),
  number: (input) => input.toggleOrderedList(),
};

const TOGGLE_LETTER: Record<
  NoteLetter,
  (input: EnrichedTextInputInstance) => void
> = {
  bold: (input) => input.toggleBold(),
  italic: (input) => input.toggleItalic(),
  underline: (input) => input.toggleUnderline(),
  strike: (input) => input.toggleStrikeThrough(),
};

function paragraphOf(state: OnChangeStateEvent): NoteParagraph {
  if (state.h2.isActive) return "h1";
  if (state.h3.isActive) return "h2";
  if (state.h4.isActive) return "h3";
  if (state.blockQuote.isActive) return "quote";
  if (state.checkboxList.isActive) return "check";
  if (state.unorderedList.isActive) return "bullet";
  if (state.orderedList.isActive) return "number";
  return "text";
}

interface NoteInputProps {
  ref: Ref<NoteInputHandle>;
  initialDoc: NoteDoc;
  docRef: React.RefObject<NoteDoc>;
  isEmpty: boolean;
  autoFocus: boolean;
  topInset: number;
  bottomInset: number;
  onChange: (doc: NoteDoc) => void;
  onFormatChange: (format: NoteFormat | null) => void;
  onPasteImages: (images: PastedImage[]) => void;
}

export function NoteInput({
  ref,
  initialDoc,
  docRef,
  isEmpty,
  autoFocus,
  topInset,
  bottomInset,
  onChange,
  onFormatChange,
  onPasteImages,
}: NoteInputProps) {
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const look = useMemo(
    () => createNoteLook(theme.dark, width - SIDE_PADDING * 2),
    [theme.dark, width],
  );
  const [initialHtml] = useState(() => toHtml(initialDoc, look));
  const [isInTitle, setIsInTitle] = useState(true);

  const inputRef = useRef<EnrichedTextInputInstance>(null);
  // Lo que hay ahora mismo en el campo, que puede ir por detrás de la nota
  const shownRef = useRef(initialDoc);
  // Cambio mandado al campo del que aún no ha llegado respuesta
  const sentRef = useRef<{ before: NoteDoc; after: NoteDoc } | null>(null);
  const isCleanRef = useRef(true);
  const lastCleanedRef = useRef("");
  const selectionRef = useRef({ start: 0, end: 0 });
  const isFocusedRef = useRef(false);
  const styleRef = useRef<OnChangeStateEvent | null>(null);

  const pushTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const settleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const echoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      [pushTimer, settleTimer, echoTimer].forEach((timer) => {
        if (timer.current) clearTimeout(timer.current);
      });
    },
    [],
  );

  // Cambia el texto del campo por el de la nota, con el cursor en la misma palabra
  const push = useCallback(
    (caret?: number) => {
      if (pushTimer.current) clearTimeout(pushTimer.current);
      pushTimer.current = null;
      const input = inputRef.current;
      if (!input) return;

      const before = shownRef.current;
      const after = docRef.current;
      const [from, to] = [flatText(before), flatText(after)];
      const { start, end } = selectionRef.current;
      const selection =
        caret === undefined
          ? {
              start: shiftOffset(from, to, start),
              end: shiftOffset(from, to, end),
            }
          : { start: caret, end: caret };

      const html = toHtml(after, look);
      sentRef.current = { before, after };
      shownRef.current = after;
      isCleanRef.current = true;
      lastCleanedRef.current = html;
      selectionRef.current = selection;
      if (echoTimer.current) clearTimeout(echoTimer.current);
      echoTimer.current = setTimeout(() => {
        sentRef.current = null;
      }, ECHO_TIMEOUT);

      input.setValue(html);
      if (caret !== undefined && !isFocusedRef.current) input.focus();
      if (caret !== undefined || isFocusedRef.current) {
        input.setSelection(selection.start, selection.end);
      }
    },
    [docRef, look],
  );

  const schedulePush = useCallback(() => {
    if (pushTimer.current) clearTimeout(pushTimer.current);
    pushTimer.current = null;
    const isOutdated = !looksSame(shownRef.current, docRef.current);
    const isDirty =
      !isCleanRef.current &&
      toHtml(docRef.current, look) !== lastCleanedRef.current;
    if (!isOutdated && !isDirty) return;
    pushTimer.current = setTimeout(() => push(), IDLE_DELAY);
  }, [docRef, look, push]);

  // La primera línea es siempre el título, y solo ella
  const settle = useCallback(() => {
    if (settleTimer.current) clearTimeout(settleTimer.current);
    settleTimer.current = setTimeout(() => {
      const style = styleRef.current;
      const input = inputRef.current;
      if (!input || !isFocusedRef.current || sentRef.current) return;
      const { start, end } = selectionRef.current;
      const titleLength = shownRef.current.title.length;
      const inTitle = end <= titleLength;
      const inBody = start > titleLength;
      const isTitle = !!style?.h1.isActive;
      if ((inTitle && !isTitle) || (inBody && isTitle)) input.toggleH1();
    }, SETTLE_DELAY);
  }, []);

  const handleHtml = useCallback(
    (html: string) => {
      const { rows, isClean } = parseHtml(html, look);
      const sent = sentRef.current;
      let base = shownRef.current;
      let isStale = false;

      if (sent) {
        const echo = docFromRows(sent.after, rows);
        if (looksSame(echo, sent.after)) {
          sentRef.current = null;
          shownRef.current = echo;
          isCleanRef.current = isClean;
          settle();
          schedulePush();
          return;
        }
        // Escrito justo antes de que el campo recibiera el cambio: allí ya se ha perdido
        isStale =
          textDistance(sent.before, docFromRows(sent.before, rows)) <
          textDistance(sent.after, echo);
        base = isStale ? sent.before : sent.after;
        if (!isStale) sentRef.current = null;
      }

      const local = docFromRows(base, rows);
      if (!isStale) {
        shownRef.current = local;
        isCleanRef.current = isClean;
      }
      if (!looksSame(local, base)) {
        const current = docRef.current;
        const left =
          !isStale && looksSame(current, base)
            ? leaveQuote(base.lines, local.lines)
            : null;
        if (left) {
          const next = { ...local, lines: left.lines };
          onChange(next);
          push(flatOffset(next, left.caret));
          return;
        }
        onChange(
          looksSame(current, base) ? local : mergeDocs(base, local, current),
        );
      }
      settle();
      schedulePush();
    },
    [docRef, look, onChange, push, schedulePush, settle],
  );

  // Al final de la nota, en un renglón vacío, para seguir desde el título o sin estar escribiendo
  const moveToEnd = useCallback(() => {
    const { lines, caret } = withBlankEnd(docRef.current.lines);
    const next = { ...docRef.current, lines };
    if (lines !== docRef.current.lines) onChange(next);
    push(flatOffset(next, caret));
  }, [docRef, onChange, push]);

  // El formato solo se aplica al cuerpo: el título va siempre igual
  const ensureInBody = useCallback(() => {
    const isInBody =
      isFocusedRef.current &&
      selectionRef.current.start > shownRef.current.title.length;
    if (!isInBody) moveToEnd();
    return isInBody;
  }, [moveToEnd]);

  const setParagraph = useCallback(
    (paragraph: NoteParagraph) => {
      const isInBody = ensureInBody();
      const input = inputRef.current;
      const current =
        isInBody && styleRef.current ? paragraphOf(styleRef.current) : "text";
      // En el campo cada tipo se pone y se quita con la misma orden
      const target = paragraph === "text" ? current : paragraph;
      if (!input || target === "text") return;
      TOGGLE_PARAGRAPH[target](input);
    },
    [ensureInBody],
  );

  const toggleLetter = useCallback(
    (letter: NoteLetter) => {
      ensureInBody();
      if (inputRef.current) TOGGLE_LETTER[letter](inputRef.current);
    },
    [ensureInBody],
  );

  const setTint = useCallback(
    (tint: NoteTint, color: NoteColor | null) => {
      ensureInBody();
      const value = color && colorHex(tint, color, theme.dark);
      inputRef.current?.setStyle(
        tint === "color"
          ? { foregroundColor: value }
          : { backgroundColor: value },
      );
    },
    [ensureInBody, theme.dark],
  );

  const addImages = useCallback(
    (paths: string[]) => {
      const { lines, caret } = insertImages(
        docRef.current.lines,
        paths,
        caretFrom(docRef.current, selectionRef.current.start),
      );
      const next = { ...docRef.current, lines };
      onChange(next);
      push(flatOffset(next, caret));
    },
    [docRef, onChange, push],
  );

  useImperativeHandle(
    ref,
    () => ({
      refresh: schedulePush,
      setParagraph,
      toggleLetter,
      setTint,
      addImages,
    }),
    [schedulePush, setParagraph, toggleLetter, setTint, addImages],
  );

  // Al cambiar entre claro y oscuro, los colores del texto son otros
  const paintedLookRef = useRef(look);
  useEffect(() => {
    if (paintedLookRef.current === look) return;
    paintedLookRef.current = look;
    push();
  }, [look, push]);

  const updateFormat = useCallback(() => {
    const state = styleRef.current;
    if (!isFocusedRef.current || !state) {
      onFormatChange(null);
      return;
    }
    const { start, end } = selectionRef.current;
    const isTitle = start <= shownRef.current.title.length;
    setIsInTitle(isTitle);
    onFormatChange({
      paragraph: paragraphOf(state),
      isTitle,
      letters: {
        bold: state.bold.isActive,
        italic: state.italic.isActive,
        underline: state.underline.isActive,
        strike: state.strikeThrough.isActive,
      },
      isBoldBlocked: state.bold.isBlocking,
      color: colorName("color", state.customStyle.foregroundColor),
      highlight: colorName("bg", state.customStyle.backgroundColor),
      link: start === end ? linkAt(shownRef.current, start) : null,
    });
  }, [onFormatChange]);

  return (
    <View style={styles.container}>
      <EnrichedTextInput
        ref={inputRef}
        defaultValue={initialHtml}
        autoFocus={autoFocus}
        style={{
          ...styles.input,
          color: theme.colors.onSurface,
          paddingTop: topInset,
          paddingBottom: bottomInset,
        }}
        htmlStyle={{
          h1: { fontSize: TITLE_SIZE, bold: true },
          h2: { fontSize: 24, bold: true },
          h3: { fontSize: 21, bold: true },
          h4: { fontSize: 18, bold: true },
          blockquote: {
            borderColor: theme.colors.primary,
            borderWidth: 3,
            gapWidth: 14,
            color: theme.colors.onSurfaceVariant,
          },
          a: { color: theme.colors.primary, textDecorationLine: "underline" },
          ul: {
            bulletColor: theme.colors.onSurfaceVariant,
            bulletSize: 6,
            gapWidth: 14,
            marginLeft: 8,
          },
          ol: {
            markerColor: theme.colors.onSurfaceVariant,
            gapWidth: 10,
            marginLeft: 8,
          },
          ulCheckbox: {
            boxSize: 22,
            gapWidth: 12,
            marginLeft: 0,
            boxColor: theme.colors.primary,
          },
        }}
        selectionColor={theme.colors.primary}
        cursorColor={theme.colors.primary}
        linkRegex={LINK_REGEX}
        textShortcuts={isInTitle ? NO_SHORTCUTS : SHORTCUTS}
        onChangeHtml={({ nativeEvent }) => handleHtml(nativeEvent.value)}
        onChangeState={({ nativeEvent }) => {
          styleRef.current = nativeEvent;
          updateFormat();
          settle();
        }}
        onChangeSelection={({ nativeEvent: { start, end } }) => {
          selectionRef.current = { start, end };
          updateFormat();
          settle();
        }}
        onFocus={() => {
          isFocusedRef.current = true;
          updateFormat();
          settle();
        }}
        onBlur={() => {
          isFocusedRef.current = false;
          updateFormat();
        }}
        onPasteImages={({ nativeEvent }) => onPasteImages(nativeEvent.images)}
      />
      {isEmpty && (
        <Text
          pointerEvents="none"
          style={[
            styles.placeholder,
            { top: topInset, color: theme.colors.onSurfaceVariant },
          ]}
        >
          {t("agenda.form.titlePlaceholder")}
        </Text>
      )}
    </View>
  );
}

export const isBlankDoc = (doc: NoteDoc) =>
  isEmptyDoc(doc) && doc.lines.length === 0;

const NO_SHORTCUTS: TextShortcut[] = [];
const SHORTCUTS: TextShortcut[] = [
  { trigger: "- ", style: "unordered_list" },
  { trigger: "1. ", style: "ordered_list" },
  { trigger: "[] ", style: "checkbox_list" },
  { trigger: "# ", style: "h2" },
  { trigger: "## ", style: "h3" },
  { trigger: "### ", style: "h4" },
  { trigger: "> ", style: "blockquote" },
  { trigger: "**", style: "bold" },
  { trigger: "~~", style: "strikethrough" },
];

const styles = StyleSheet.create({
  container: { flex: 1 },
  input: {
    flex: 1,
    fontFamily: "Archivo-Regular",
    fontSize: 17,
    lineHeight: 26,
    paddingHorizontal: SIDE_PADDING,
  },
  placeholder: {
    position: "absolute",
    left: SIDE_PADDING,
    fontFamily: "Archivo-Bold",
    fontSize: TITLE_SIZE,
    lineHeight: 34,
  },
});
