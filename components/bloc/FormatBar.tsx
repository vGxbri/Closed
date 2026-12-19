/**
 * Barra de formato del Bloc
 * Una cápsula de cristal con lo más usado y, al tocar «Aa», un panel encima con el tipo de
 * párrafo, la letra, las listas y los colores. Marca lo que hay donde está el cursor.
 */

import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import {
  GlassView,
  isGlassEffectAPIAvailable,
  isLiquidGlassAvailable,
} from "expo-glass-effect";
import * as Haptics from "expo-haptics";
import React, { useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleProp,
  StyleSheet,
  View,
  ViewStyle,
} from "react-native";
import { Text, useTheme } from "react-native-paper";
import Animated, { Keyframe } from "react-native-reanimated";

import {
  NoteFormat,
  NoteLetter,
  NoteParagraph,
} from "@/components/bloc/NoteInput";
import { colorHex, NOTE_COLORS, NoteColor } from "@/components/bloc/noteLook";
import { t } from "@/lib/i18n";
import type { NoteTint } from "@/lib/noteHtml";

const glassAvailable = isLiquidGlassAvailable() && isGlassEffectAPIAvailable();

const ROW_HEIGHT = 44;
const PANEL_PADDING = 6;
const PANEL_GAP = 10;

export const FORMAT_BAR_HEIGHT = ROW_HEIGHT;
/** Lo que ocupa el panel abierto por encima de la cápsula. */
export const FORMAT_PANEL_HEIGHT =
  ROW_HEIGHT * 2 + PANEL_PADDING * 2 + PANEL_GAP;

type MaterialIcon = keyof typeof MaterialCommunityIcons.glyphMap;

// Solo se mueve: un cristal con la opacidad animada deja de verse
const panelEnter = new Keyframe({
  0: { transform: [{ translateY: 14 }, { scale: 0.94 }] },
  100: { transform: [{ translateY: 0 }, { scale: 1 }] },
}).duration(160);

interface GlassProps {
  style: StyleProp<ViewStyle>;
  children: React.ReactNode;
}

function Glass({ style, children }: GlassProps) {
  const theme = useTheme();
  if (glassAvailable) {
    return (
      <GlassView style={style} glassEffectStyle="regular">
        {children}
      </GlassView>
    );
  }
  return (
    <View
      style={[
        style,
        {
          backgroundColor: theme.colors.surface,
          borderColor: theme.colors.outlineVariant,
          borderWidth: StyleSheet.hairlineWidth,
        },
      ]}
    >
      {children}
    </View>
  );
}

interface BarButtonProps {
  label: string;
  selected?: boolean;
  disabled?: boolean;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
  children: (color: string) => React.ReactNode;
}

function BarButton({
  label,
  selected = false,
  disabled = false,
  onPress,
  style,
  children,
}: BarButtonProps) {
  const theme = useTheme();
  const fill = theme.dark ? "rgba(255,255,255,0.1)" : "rgba(0,0,0,0.06)";

  return (
    <Pressable
      onPress={() => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        onPress();
      }}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected, disabled }}
      style={({ pressed }) => [
        styles.button,
        style,
        { opacity: disabled ? 0.3 : pressed ? 0.55 : 1 },
      ]}
    >
      {/* Aparte: en Android un fondo que cambia pierde las esquinas redondeadas */}
      {selected && <View style={[styles.fill, { backgroundColor: fill }]} />}
      {children(selected ? theme.colors.primary : theme.colors.onSurface)}
    </Pressable>
  );
}

const HEADINGS = [
  { paragraph: "h1", text: "H1", label: "bloc.editor.title" },
  { paragraph: "h2", text: "H2", label: "bloc.editor.heading" },
  { paragraph: "h3", text: "H3", label: "bloc.editor.subheading" },
] as const;

const LETTERS: { letter: NoteLetter; icon: MaterialIcon }[] = [
  { letter: "bold", icon: "format-bold" },
  { letter: "italic", icon: "format-italic" },
  { letter: "underline", icon: "format-underline" },
  { letter: "strike", icon: "format-strikethrough-variant" },
];

const LISTS = [
  {
    paragraph: "bullet",
    icon: "format-list-bulleted",
    label: "bloc.editor.bullets",
  },
  {
    paragraph: "number",
    icon: "format-list-numbered",
    label: "bloc.editor.numbers",
  },
] as const;

interface FormatBarProps {
  /** Null si no se está escribiendo. */
  format: NoteFormat | null;
  isPanelOpen: boolean;
  isUploading: boolean;
  onTogglePanel: () => void;
  onParagraph: (paragraph: NoteParagraph) => void;
  onLetter: (letter: NoteLetter) => void;
  onTint: (tint: NoteTint, color: NoteColor | null) => void;
  onAddImage: () => void;
  onOpenLink: (url: string) => void;
}

export function FormatBar({
  format,
  isPanelOpen,
  isUploading,
  onTogglePanel,
  onParagraph,
  onLetter,
  onTint,
  onAddImage,
  onOpenLink,
}: FormatBarProps) {
  const theme = useTheme();
  const [isPalette, setIsPalette] = useState(false);
  const isTitle = !!format?.isTitle;
  const paragraph = format && !isTitle ? format.paragraph : null;
  const link = format?.link;

  const renderFormats = () => (
    <View style={styles.panelRows}>
      <View style={styles.row}>
        {HEADINGS.map(({ paragraph: heading, text, label }) => (
          <BarButton
            key={heading}
            label={t(label)}
            selected={paragraph === heading}
            onPress={() => onParagraph(heading)}
            style={styles.flex}
          >
            {(color) => <Text style={[styles.letter, { color }]}>{text}</Text>}
          </BarButton>
        ))}
        <BarButton
          label={t("bloc.editor.body")}
          selected={paragraph === "text"}
          onPress={() => onParagraph("text")}
          style={styles.wide}
        >
          {(color) => (
            <Text numberOfLines={1} style={[styles.body, { color }]}>
              {t("bloc.editor.body")}
            </Text>
          )}
        </BarButton>
        <BarButton
          label={t("bloc.editor.quote")}
          selected={paragraph === "quote"}
          onPress={() => onParagraph("quote")}
          style={styles.flex}
        >
          {(color) => (
            <MaterialCommunityIcons
              name="format-quote-close"
              size={23}
              color={color}
            />
          )}
        </BarButton>
      </View>
      <View style={styles.row}>
        {LETTERS.map(({ letter, icon }) => (
          <BarButton
            key={letter}
            label={t(`bloc.editor.${letter}`)}
            selected={!isTitle && !!format?.letters[letter]}
            disabled={isTitle || (letter === "bold" && !!format?.isBoldBlocked)}
            onPress={() => onLetter(letter)}
            style={styles.flex}
          >
            {(color) => (
              <MaterialCommunityIcons name={icon} size={23} color={color} />
            )}
          </BarButton>
        ))}
        {LISTS.map(({ paragraph: list, icon, label }) => (
          <BarButton
            key={list}
            label={t(label)}
            selected={paragraph === list}
            onPress={() => onParagraph(list)}
            style={styles.flex}
          >
            {(color) => (
              <MaterialCommunityIcons name={icon} size={23} color={color} />
            )}
          </BarButton>
        ))}
        <BarButton
          label={t("bloc.editor.colors")}
          disabled={isTitle}
          onPress={() => setIsPalette(true)}
          style={styles.flex}
        >
          {(color) => (
            <Ionicons
              name="color-palette-outline"
              size={22}
              color={
                format?.color
                  ? colorHex("color", format.color, theme.dark)
                  : color
              }
            />
          )}
        </BarButton>
      </View>
    </View>
  );

  const renderSwatches = (tint: NoteTint) => {
    const active = tint === "color" ? format?.color : format?.highlight;
    return (
      <View style={styles.row}>
        {[null, ...NOTE_COLORS].map((color) => {
          const tone = color && colorHex(tint, color, theme.dark);
          return (
            <BarButton
              key={color ?? "none"}
              label={t(
                tint === "color"
                  ? "bloc.editor.textColor"
                  : "bloc.editor.highlight",
                { color: t(`bloc.editor.color.${color ?? "none"}`) },
              )}
              selected={!!format && !isTitle && (active ?? null) === color}
              disabled={isTitle}
              onPress={() => onTint(tint, color)}
              style={styles.flex}
            >
              {() => (
                <View
                  style={[
                    styles.swatch,
                    tint === "bg" &&
                      (tone
                        ? { backgroundColor: `${tone}66` }
                        : {
                            borderWidth: 1,
                            borderColor: theme.colors.outlineVariant,
                          }),
                  ]}
                >
                  <Text
                    style={[
                      styles.letter,
                      {
                        color:
                          tint === "color" && tone
                            ? tone
                            : theme.colors.onSurface,
                      },
                    ]}
                  >
                    A
                  </Text>
                </View>
              )}
            </BarButton>
          );
        })}
      </View>
    );
  };

  const renderPalette = () => (
    <View style={styles.palette}>
      <BarButton
        label={t("bloc.editor.backToFormat")}
        onPress={() => setIsPalette(false)}
        style={styles.back}
      >
        {(color) => <Ionicons name="chevron-back" size={22} color={color} />}
      </BarButton>
      <View style={[styles.panelRows, styles.flex]}>
        {renderSwatches("color")}
        {renderSwatches("bg")}
      </View>
    </View>
  );

  return (
    <View pointerEvents="box-none">
      {isPanelOpen && (
        <Animated.View entering={panelEnter} style={styles.panelWrap}>
          <Glass style={styles.panel}>
            {isPalette ? renderPalette() : renderFormats()}
          </Glass>
        </Animated.View>
      )}

      <Glass style={styles.bar}>
        <BarButton
          label={t("bloc.editor.format")}
          selected={isPanelOpen}
          onPress={() => {
            setIsPalette(false);
            onTogglePanel();
          }}
        >
          {(color) => <Ionicons name="text" size={23} color={color} />}
        </BarButton>
        <BarButton
          label={t("bloc.editor.checkbox")}
          selected={paragraph === "check"}
          onPress={() => onParagraph("check")}
        >
          {(color) => (
            <Ionicons name="checkmark-circle-outline" size={23} color={color} />
          )}
        </BarButton>
        <BarButton
          label={t(isUploading ? "bloc.editor.uploading" : "bloc.editor.image")}
          disabled={isUploading}
          onPress={onAddImage}
        >
          {(color) =>
            isUploading ? (
              <ActivityIndicator size="small" color={color} />
            ) : (
              <Ionicons name="image-outline" size={23} color={color} />
            )
          }
        </BarButton>
        {!!link && (
          <BarButton
            label={t("bloc.editor.openLink")}
            onPress={() => onOpenLink(link)}
          >
            {() => (
              <Ionicons
                name="open-outline"
                size={22}
                color={theme.colors.primary}
              />
            )}
          </BarButton>
        )}
      </Glass>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    alignSelf: "flex-start",
    height: ROW_HEIGHT,
    borderRadius: ROW_HEIGHT / 2,
    paddingHorizontal: 4,
  },
  panelWrap: {
    marginBottom: PANEL_GAP,
  },
  panel: {
    padding: PANEL_PADDING,
    borderRadius: 24,
  },
  panelRows: {
    height: ROW_HEIGHT * 2,
  },
  palette: {
    flexDirection: "row",
  },
  row: {
    flexDirection: "row",
    height: ROW_HEIGHT,
  },
  button: {
    width: 50,
    height: ROW_HEIGHT,
    alignItems: "center",
    justifyContent: "center",
  },
  fill: {
    ...StyleSheet.absoluteFill,
    margin: 3,
    borderRadius: 19,
  },
  flex: {
    flex: 1,
    width: undefined,
  },
  wide: {
    flex: 1.5,
    width: undefined,
  },
  back: {
    width: 40,
    height: ROW_HEIGHT * 2,
  },
  letter: {
    fontFamily: "Archivo-Bold",
    fontSize: 17,
  },
  body: {
    fontFamily: "Archivo-Medium",
    fontSize: 16,
  },
  swatch: {
    width: 28,
    height: 28,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
});
