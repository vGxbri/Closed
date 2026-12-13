/**
 * Foto con zoom para los visores
 * Pellizcar para acercar alrededor de los dedos, doble toque para acercar o volver,
 * y arrastrar para moverse por la foto acercada, como en Fotos. Un toque simple
 * avisa al visor para enseñar u ocultar sus barras.
 */

import React from "react";
import { StyleSheet, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withDecay,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { t } from "@/lib/i18n";

const MAX_SCALE = 5;
const DOUBLE_TAP_SCALE = 2.5;
const SPRING = { duration: 320, dampingRatio: 0.9 };

interface ZoomableImageProps {
  /** Tamaño de la página del visor. */
  width: number;
  height: number;
  /** Tamaño con el que se ve la foto entera, para no dejar que se salga al moverla. */
  contentWidth: number;
  contentHeight: number;
  /** Se acerca o vuelve al tamaño normal: el visor bloquea el carrusel y el arrastre para cerrar. */
  onZoomChange: (zoomed: boolean) => void;
  onTap: () => void;
  accessibilityLabel: string;
  children: React.ReactNode;
}

export function ZoomableImage({
  width,
  height,
  contentWidth,
  contentHeight,
  onZoomChange,
  onTap,
  accessibilityLabel,
  children,
}: ZoomableImageProps) {
  const scale = useSharedValue(1);
  const savedScale = useSharedValue(1);
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const savedTx = useSharedValue(0);
  const savedTy = useSharedValue(0);
  // Punto entre los dedos al empezar a pellizcar, desde el centro de la página
  const focalX = useSharedValue(0);
  const focalY = useSharedValue(0);

  // Cuánto puede moverse la foto acercada sin dejar hueco en los bordes
  const limits = (s: number) => {
    "worklet";
    return {
      x: Math.max(0, (contentWidth * s - width) / 2),
      y: Math.max(0, (contentHeight * s - height) / 2),
    };
  };

  const clamp = (value: number, max: number) => {
    "worklet";
    return Math.min(max, Math.max(-max, value));
  };

  const settle = (s: number) => {
    "worklet";
    const target = Math.min(MAX_SCALE, Math.max(1, s));
    const { x, y } = limits(target);
    scale.set(withSpring(target, SPRING));
    tx.set(withSpring(clamp(tx.get(), x), SPRING));
    ty.set(withSpring(clamp(ty.get(), y), SPRING));
    savedScale.set(target);
    runOnJS(onZoomChange)(target > 1.01);
  };

  const pinch = Gesture.Pinch()
    .onStart((event) => {
      savedScale.set(scale.get());
      savedTx.set(tx.get());
      savedTy.set(ty.get());
      focalX.set(event.focalX - width / 2);
      focalY.set(event.focalY - height / 2);
      runOnJS(onZoomChange)(true);
    })
    .onUpdate((event) => {
      // Un poco por debajo de 1 y por encima del máximo, con resistencia
      const raw = savedScale.get() * event.scale;
      const s =
        raw < 1
          ? 1 - (1 - raw) * 0.4
          : raw > MAX_SCALE
            ? MAX_SCALE + (raw - MAX_SCALE) * 0.3
            : raw;
      const ratio = s / savedScale.get();
      // El punto que estaba entre los dedos se queda entre los dedos
      tx.set(focalX.get() - (focalX.get() - savedTx.get()) * ratio);
      ty.set(focalY.get() - (focalY.get() - savedTy.get()) * ratio);
      scale.set(s);
    })
    .onEnd(() => {
      if (scale.get() <= 1) {
        scale.set(withSpring(1, SPRING));
        tx.set(withSpring(0, SPRING));
        ty.set(withSpring(0, SPRING));
        savedScale.set(1);
        runOnJS(onZoomChange)(false);
      } else {
        settle(scale.get());
      }
    });

  // Solo mueve la foto si está acercada; si no, deja pasar el gesto al carrusel y al visor
  const pan = Gesture.Pan()
    .manualActivation(true)
    .maxPointers(1)
    .onTouchesMove((_, manager) => {
      if (scale.get() > 1.01) manager.activate();
      else manager.fail();
    })
    .onStart(() => {
      savedTx.set(tx.get());
      savedTy.set(ty.get());
    })
    .onUpdate((event) => {
      const { x, y } = limits(scale.get());
      tx.set(clamp(savedTx.get() + event.translationX, x));
      ty.set(clamp(savedTy.get() + event.translationY, y));
    })
    .onEnd((event) => {
      const { x, y } = limits(scale.get());
      tx.set(withDecay({ velocity: event.velocityX, clamp: [-x, x] }));
      ty.set(withDecay({ velocity: event.velocityY, clamp: [-y, y] }));
    });

  const doubleTap = Gesture.Tap()
    .numberOfTaps(2)
    .onEnd((event) => {
      if (scale.get() > 1.01) {
        scale.set(withTiming(1, { duration: 250 }));
        tx.set(withTiming(0, { duration: 250 }));
        ty.set(withTiming(0, { duration: 250 }));
        savedScale.set(1);
        runOnJS(onZoomChange)(false);
        return;
      }
      // Acerca hacia el punto tocado
      const s = DOUBLE_TAP_SCALE;
      const { x, y } = limits(s);
      const fx = event.x - width / 2;
      const fy = event.y - height / 2;
      scale.set(withTiming(s, { duration: 250 }));
      tx.set(withTiming(clamp(-fx * (s - 1), x), { duration: 250 }));
      ty.set(withTiming(clamp(-fy * (s - 1), y), { duration: 250 }));
      savedScale.set(s);
      runOnJS(onZoomChange)(true);
    });

  const singleTap = Gesture.Tap()
    .numberOfTaps(1)
    .onEnd(() => {
      runOnJS(onTap)();
    });

  const gesture = Gesture.Race(
    Gesture.Simultaneous(pinch, pan),
    Gesture.Exclusive(doubleTap, singleTap),
  );

  const style = useAnimatedStyle(() => ({
    transform: [
      { translateX: tx.get() },
      { translateY: ty.get() },
      { scale: scale.get() },
    ],
  }));

  return (
    <GestureDetector gesture={gesture}>
      <View
        style={[styles.page, { width, height }]}
        collapsable={false}
        accessible
        accessibilityRole="image"
        accessibilityLabel={accessibilityLabel}
        accessibilityHint={t("media.zoomHint")}
        onAccessibilityTap={onTap}
      >
        <Animated.View style={[styles.content, style]}>
          {children}
        </Animated.View>
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  page: {
    overflow: "hidden",
  },
  content: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
});
