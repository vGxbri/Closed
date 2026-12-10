/**
 * Pie pegado al teclado
 * Contenedor del botón principal de un formulario: sube y baja con el teclado fotograma
 * a fotograma y, al abrirse, deja hueco al botón de ocultarlo.
 */

import React from "react";
import { Platform, StyleProp, ViewStyle } from "react-native";
import { useReanimatedKeyboardAnimation } from "react-native-keyboard-controller";
import Animated, {
  interpolate,
  useAnimatedStyle,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  KEYBOARD_DISMISS_RIGHT,
  KEYBOARD_DISMISS_SIZE,
} from "./KeyboardDismissButton";

const PADDING_HORIZONTAL = 24;
const PADDING_VERTICAL = 12;
// Margen derecho con el teclado abierto: el botón de ocultarlo va a la misma altura
const PADDING_RIGHT_OPEN = KEYBOARD_DISMISS_RIGHT + KEYBOARD_DISMISS_SIZE + 10;

interface KeyboardFooterProps {
  children: React.ReactNode;
  /**
   * El pie ya está por encima del área segura inferior (su contenedor la descuenta):
   * solo sube lo que el teclado sobrepase de ella. Si es false, la añade él mismo.
   */
  aboveSafeArea?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function KeyboardFooter({
  children,
  aboveSafeArea = true,
  style,
}: KeyboardFooterProps) {
  const insets = useSafeAreaInsets();
  const { height, progress } = useReanimatedKeyboardAnimation();
  const bottomInset = insets.bottom;
  const leaveDismissGap = Platform.OS === "ios";

  const animatedStyle = useAnimatedStyle(() => {
    const keyboard = Math.abs(height.value);
    const lift = aboveSafeArea
      ? Math.max(0, keyboard - bottomInset)
      : Math.max(bottomInset, keyboard);

    return {
      paddingBottom: PADDING_VERTICAL + lift,
      paddingRight: leaveDismissGap
        ? interpolate(
            progress.value,
            [0, 1],
            [PADDING_HORIZONTAL, PADDING_RIGHT_OPEN],
          )
        : PADDING_HORIZONTAL,
    };
  });

  return (
    <Animated.View
      style={[
        {
          paddingTop: PADDING_VERTICAL,
          paddingLeft: PADDING_HORIZONTAL,
        },
        style,
        animatedStyle,
      ]}
    >
      {children}
    </Animated.View>
  );
}
