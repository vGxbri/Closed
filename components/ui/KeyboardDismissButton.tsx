/**
 * Botón para ocultar el teclado
 * Botón flotante que aparece sobre la esquina derecha del teclado en toda la app.
 * Solo iOS: en Android el propio sistema ya ofrece cómo ocultarlo.
 */

import {
  GlassView,
  isGlassEffectAPIAvailable,
  isLiquidGlassAvailable,
} from "expo-glass-effect";
import { useSegments } from "expo-router";
import { SymbolView } from "expo-symbols";
import React, { useState } from "react";
import { Platform, Pressable, StyleSheet } from "react-native";
import {
  KeyboardController,
  useGenericKeyboardHandler,
} from "react-native-keyboard-controller";
import { useTheme } from "react-native-paper";
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
} from "react-native-reanimated";
import { FullWindowOverlay } from "react-native-screens";
import { t } from "@/lib/i18n";

// Medidas públicas: las pantallas que anclan algo sobre el teclado las usan para dejarle hueco
export const KEYBOARD_DISMISS_SIZE = 44;
export const KEYBOARD_DISMISS_RIGHT = 16;
export const KEYBOARD_DISMISS_GAP = 16;

const glassAvailable = isLiquidGlassAvailable() && isGlassEffectAPIAvailable();

// `Keyboard.dismiss` solo conoce los campos de React Native y no cierra el editor del Bloc
const hideKeyboard = () => {
  KeyboardController.dismiss();
};

export function KeyboardDismissButton() {
  const theme = useTheme();
  const segments = useSegments() as string[];
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const height = useSharedValue(0);
  const progress = useSharedValue(0);

  // Sigue al teclado fotograma a fotograma, igual que los pies de los formularios.
  // Se monta en cuanto el teclado empieza a subir y se desmonta cuando ha terminado de bajar.
  // No cambia el modo del teclado en Android, porque el botón solo existe en iOS.
  useGenericKeyboardHandler(
    {
      onStart: (event) => {
        "worklet";
        if (event.height > 0) runOnJS(setKeyboardOpen)(true);
      },
      onMove: (event) => {
        "worklet";
        height.value = event.height;
        progress.value = event.progress;
      },
      onInteractive: (event) => {
        "worklet";
        height.value = event.height;
        progress.value = event.progress;
      },
      onEnd: (event) => {
        "worklet";
        height.value = event.height;
        progress.value = event.progress;
        if (event.height === 0) runOnJS(setKeyboardOpen)(false);
      },
    },
    [],
  );

  // Sale de detrás del teclado mientras sube y acaba a la misma altura que los pies
  const animatedStyle = useAnimatedStyle(() => ({
    transform: [
      {
        translateY:
          (1 - progress.value) * KEYBOARD_DISMISS_SIZE -
          height.value -
          KEYBOARD_DISMISS_GAP * progress.value,
      },
    ],
  }));

  // En el chat el botón de enviar ocupa ese sitio y el teclado ya se oculta arrastrando
  const inChat = segments[segments.length - 1] === "messages";
  const visible = Platform.OS === "ios" && keyboardOpen && !inChat;

  if (!visible) return null;

  const icon = (
    <SymbolView
      name="keyboard.chevron.compact.down"
      size={22}
      tintColor={theme.colors.onSurface}
    />
  );

  // Va en una capa por encima de toda la ventana para verse también sobre los modales nativos.
  // El teclado queda por delante de esa capa, así que el botón parece salir de dentro de él.
  return (
    <FullWindowOverlay>
      <Animated.View style={[styles.anchor, animatedStyle]}>
        {glassAvailable ? (
          <GlassView style={styles.button} isInteractive>
            <Pressable
              onPress={hideKeyboard}
              accessibilityRole="button"
              accessibilityLabel={t("common.hideKeyboard")}
              hitSlop={6}
              style={styles.pressable}
            >
              {icon}
            </Pressable>
          </GlassView>
        ) : (
          <Pressable
            onPress={hideKeyboard}
            accessibilityRole="button"
            accessibilityLabel={t("common.hideKeyboard")}
            hitSlop={6}
            style={[
              styles.button,
              styles.buttonSolid,
              styles.pressable,
              {
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.outlineVariant,
              },
            ]}
          >
            {icon}
          </Pressable>
        )}
      </Animated.View>
    </FullWindowOverlay>
  );
}

const styles = StyleSheet.create({
  anchor: {
    position: "absolute",
    bottom: 0,
    right: KEYBOARD_DISMISS_RIGHT,
    width: KEYBOARD_DISMISS_SIZE,
    height: KEYBOARD_DISMISS_SIZE,
  },
  button: {
    width: KEYBOARD_DISMISS_SIZE,
    height: KEYBOARD_DISMISS_SIZE,
    borderRadius: KEYBOARD_DISMISS_SIZE / 2,
  },
  buttonSolid: {
    borderWidth: StyleSheet.hairlineWidth,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 6,
  },
  pressable: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
});
