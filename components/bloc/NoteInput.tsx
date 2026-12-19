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
  useRef,
  useState,
} from "react";
import { StyleSheet, View } from "react-native";
import {
  EnrichedTextInput,
  EnrichedTextInputInstance,
  OnChangeStateEvent,
} from "react-native-enriched-html";
import { Text, useTheme } from "react-native-paper";

import { t } from "@/lib/i18n";
import {
  caretAtEnd,
  isEmptyDoc,
  mergeDocs,
  NoteDoc,
  shiftOffset,
  toggleType,
} from "@/lib/noteDocument";
import {
  docFromRows,
  flatOffset,
  flatText,
  looksSame,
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

export type NoteStyle = "heading" | "check";

export interface NoteInputHandle {
  /** La nota ha cambiado desde fuera: hay que pintarla en el campo. */
  refresh: () => void;
  toggle: (style: NoteStyle) => void;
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
  onStyleChange: (style: NoteStyle | null) => void;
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
  onStyleChange,
}: NoteInputProps) {
  const theme = useTheme();
  const [initialHtml] = useState(() => toHtml(initialDoc));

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

      const html = toHtml(after);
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
    [docRef],
  );

  const schedulePush = useCallback(() => {
    if (pushTimer.current) clearTimeout(pushTimer.current);
    pushTimer.current = null;
    const isOutdated = !looksSame(shownRef.current, docRef.current);
    const isDirty =
      !isCleanRef.current && toHtml(docRef.current) !== lastCleanedRef.current;
    if (!isOutdated && !isDirty) return;
    pushTimer.current = setTimeout(() => push(), IDLE_DELAY);
  }, [docRef, push]);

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
      const { rows, isClean } = parseHtml(html);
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
        onChange(
          looksSame(current, base) ? local : mergeDocs(base, local, current),
        );
      }
      settle();
      schedulePush();
    },
    [docRef, onChange, schedulePush, settle],
  );

  const toggle = useCallback(
    (style: NoteStyle) => {
      const { start } = selectionRef.current;
      const { title } = shownRef.current;
      if (isFocusedRef.current && start > title.length) {
        if (style === "heading") inputRef.current?.toggleH2();
        else inputRef.current?.toggleCheckboxList(false);
        return;
      }
      // Desde el título, o sin estar escribiendo, se sigue al final de la nota
      const end = caretAtEnd(docRef.current.lines, true);
      const { lines, caret } = toggleType(end.lines, end.caret, style);
      const next = { ...docRef.current, lines };
      onChange(next);
      push(flatOffset(next, caret));
      // Un subtítulo vacío no existe en la nota: se activa en el campo
      if (style === "heading") inputRef.current?.toggleH2();
    },
    [docRef, onChange, push],
  );

  useImperativeHandle(ref, () => ({ refresh: schedulePush, toggle }), [
    schedulePush,
    toggle,
  ]);

  const handleState = useCallback(
    (state: OnChangeStateEvent) => {
      styleRef.current = state;
      onStyleChange(
        state.checkboxList.isActive
          ? "check"
          : state.h2.isActive
            ? "heading"
            : null,
      );
      settle();
    },
    [onStyleChange, settle],
  );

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
          h2: { fontSize: 21, bold: true },
          ulCheckbox: {
            boxSize: 22,
            gapWidth: 12,
            marginLeft: 0,
            boxColor: theme.colors.primary,
          },
        }}
        selectionColor={theme.colors.primary}
        cursorColor={theme.colors.primary}
        linkRegex={null}
        textShortcuts={NO_SHORTCUTS}
        onChangeHtml={({ nativeEvent }) => handleHtml(nativeEvent.value)}
        onChangeState={({ nativeEvent }) => handleState(nativeEvent)}
        onChangeSelection={({ nativeEvent: { start, end } }) => {
          selectionRef.current = { start, end };
          settle();
        }}
        onFocus={() => {
          isFocusedRef.current = true;
          settle();
        }}
        onBlur={() => {
          isFocusedRef.current = false;
          onStyleChange(null);
        }}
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

const NO_SHORTCUTS: [] = [];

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
