/**
 * Aspecto del texto del Bloc
 * En la nota se guarda el nombre del color, no el tono: así se lee bien en claro y en oscuro.
 */

import { Platform } from "react-native";

import { imagePath, imageSize, imageUrl } from "@/lib/noteImages";
import { NoteHtmlTheme, NoteTint } from "@/lib/noteHtml";

export const NOTE_COLORS = [
  "red",
  "orange",
  "yellow",
  "green",
  "blue",
  "purple",
  "pink",
] as const;

export type NoteColor = (typeof NOTE_COLORS)[number];

type Tones = Record<NoteColor, string>;

const TEXT_LIGHT: Tones = {
  red: "#D02F26",
  orange: "#B85C00",
  yellow: "#8A6D00",
  green: "#23804A",
  blue: "#1F6FD6",
  purple: "#7E44C9",
  pink: "#C42D78",
};

const TEXT_DARK: Tones = {
  red: "#FF6961",
  orange: "#FFA040",
  yellow: "#FFD60A",
  green: "#4CD07D",
  blue: "#64A8FF",
  purple: "#C08CFF",
  pink: "#FF7EB6",
};

// El campo los pinta translúcidos, así que sirven los mismos para claro y oscuro
const HIGHLIGHT: Tones = {
  red: "#FF453A",
  orange: "#FF9500",
  yellow: "#FFCC00",
  green: "#34C759",
  blue: "#0A84FF",
  purple: "#AF52DE",
  pink: "#FF2D8A",
};

const LIST_INDENT = 40;
const MAX_IMAGE_HEIGHT = 460;

const toneOf = (tint: NoteTint, isDark: boolean): Tones =>
  tint === "bg" ? HIGHLIGHT : isDark ? TEXT_DARK : TEXT_LIGHT;

export const colorHex = (tint: NoteTint, color: NoteColor, isDark: boolean) =>
  toneOf(tint, isDark)[color];

// Se reconocen los tonos de los dos temas: al cambiar de uno a otro el campo aún tiene el anterior
export const colorName = (
  tint: NoteTint,
  hex: string | null | undefined,
): NoteColor | undefined => {
  if (!hex) return undefined;
  const tone = hex.slice(0, 7).toUpperCase();
  return NOTE_COLORS.find(
    (color) =>
      toneOf(tint, false)[color] === tone || toneOf(tint, true)[color] === tone,
  );
};

/** `width` es el ancho que tiene el texto en la pantalla. */
export const createNoteLook = (
  isDark: boolean,
  width: number,
): NoteHtmlTheme => ({
  hexOf: (tint, name) => toneOf(tint, isDark)[name as NoteColor],
  nameOf: colorName,
  imageOf: (path, isIndented) => {
    const size = imageSize(path);
    const scale = Math.min(
      1,
      (isIndented ? width - LIST_INDENT : width) / size.width,
      MAX_IMAGE_HEIGHT / size.height,
    );
    return {
      src: imageUrl(path),
      width: Math.floor(size.width * scale),
      height: Math.floor(size.height * scale),
    };
  },
  pathOf: imagePath,
  blankEnd: Platform.OS === "android" ? "<p>&#8203;</p>" : "<br>",
});
