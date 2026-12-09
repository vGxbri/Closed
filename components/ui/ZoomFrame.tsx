/**
 * Marco de la imagen que viaja entre la cuadrícula y el visor
 * Se mueve y se recorta solo con transformaciones: la imagen se pinta una vez al tamaño
 * que tendrá en el visor y nunca cambia de tamaño. Animar left, top, width o height obliga
 * a recalcular el diseño y a reescalar la imagen en cada fotograma, y la animación se atasca.
 */

import React from "react";
import { StyleSheet } from "react-native";
import Animated, {
  SharedValue,
  useAnimatedStyle,
} from "react-native-reanimated";

interface ZoomFrameProps {
  /** Rectángulo visible en pantalla, animado. */
  x: SharedValue<number>;
  y: SharedValue<number>;
  width: SharedValue<number>;
  height: SharedValue<number>;
  opacity: SharedValue<number>;
  /** Tamaño de la foto en el visor: el contenido se pinta a este tamaño y solo se escala. */
  baseWidth: number;
  baseHeight: number;
  children: React.ReactNode;
}

export function ZoomFrame({
  x,
  y,
  width,
  height,
  opacity,
  baseWidth,
  baseHeight,
  children,
}: ZoomFrameProps) {
  const bw = Math.max(baseWidth, 1);
  const bh = Math.max(baseHeight, 1);

  // El marco recorta: se estira hasta el rectángulo visible
  const frameStyle = useAnimatedStyle(() => {
    const w = Math.max(width.get(), 1);
    const h = Math.max(height.get(), 1);
    return {
      opacity: opacity.get(),
      transform: [
        { translateX: x.get() + (w - bw) / 2 },
        { translateY: y.get() + (h - bh) / 2 },
        { scaleX: w / bw },
        { scaleY: h / bh },
      ],
    };
  });

  // El contenido deshace el estiramiento y cubre el marco sin deformarse, como contentFit cover
  const contentStyle = useAnimatedStyle(() => {
    const sx = Math.max(width.get(), 1) / bw;
    const sy = Math.max(height.get(), 1) / bh;
    const s = Math.max(sx, sy);
    return {
      transform: [{ scaleX: s / sx }, { scaleY: s / sy }],
    };
  });

  return (
    <Animated.View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.frame, { width: bw, height: bh }, frameStyle]}
    >
      <Animated.View style={[StyleSheet.absoluteFill, contentStyle]}>
        {children}
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  frame: {
    position: "absolute",
    left: 0,
    top: 0,
    overflow: "hidden",
  },
});
