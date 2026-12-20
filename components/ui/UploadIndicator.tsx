/**
 * Indicador de subida
 * Pastilla global con un anillo de progreso, el archivo por el que va y el porcentaje. Sale en
 * el sitio de los avisos y sigue ahí al cambiar de pantalla. Se aparta mientras hay un aviso.
 */

import {
  GlassView,
  isGlassEffectAPIAvailable,
  isLiquidGlassAvailable,
} from "expo-glass-effect";
import React, { useEffect, useState } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { Text, useTheme } from "react-native-paper";
import Animated, {
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { FullWindowOverlay } from "react-native-screens";
import Svg, { Circle } from "react-native-svg";

import { formatPercent } from "@/lib/format";
import { t } from "@/lib/i18n";
import { useUploadProgress } from "@/lib/uploadProgress";

const glassAvailable = isLiquidGlassAvailable() && isGlassEffectAPIAvailable();

// Como los avisos: por encima también de las pantallas modales nativas
const Host = Platform.OS === "ios" ? FullWindowOverlay : React.Fragment;

// Entra y sale por arriba, sin tocar la opacidad, que el cristal no admite
const HIDDEN_Y = -220;
const EXIT_MS = 250;
// Lo que sube en un instante no llega a sacar la pastilla
const ENTER_DELAY_MS = 300;

const RING_SIZE = 24;
const RING_STROKE = 3;
const RING_RADIUS = (RING_SIZE - RING_STROKE) / 2;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

function ProgressRing({ fraction }: { fraction: number }) {
  const theme = useTheme();
  const progress = useSharedValue(fraction);

  useEffect(() => {
    progress.set(withTiming(fraction, { duration: 250 }));
  }, [fraction, progress]);

  const animatedProps = useAnimatedProps(() => ({
    strokeDashoffset: RING_LENGTH * (1 - progress.get()),
  }));

  return (
    <Svg width={RING_SIZE} height={RING_SIZE} style={styles.ring}>
      <Circle
        cx={RING_SIZE / 2}
        cy={RING_SIZE / 2}
        r={RING_RADIUS}
        stroke={`${theme.colors.primary}33`}
        strokeWidth={RING_STROKE}
        fill="none"
      />
      <AnimatedCircle
        cx={RING_SIZE / 2}
        cy={RING_SIZE / 2}
        r={RING_RADIUS}
        stroke={theme.colors.primary}
        strokeWidth={RING_STROKE}
        strokeLinecap="round"
        strokeDasharray={RING_LENGTH}
        fill="none"
        animatedProps={animatedProps}
      />
    </Svg>
  );
}

interface UploadIndicatorProps {
  /** Distancia al borde superior: la misma que la de los avisos. */
  top: number;
  /** Hay un aviso en su sitio. */
  hidden: boolean;
}

export function UploadIndicator({ top, hidden }: UploadIndicatorProps) {
  const theme = useTheme();
  const progress = useUploadProgress();
  // Al acabar se queda con el último dato mientras sale de la pantalla
  const [shown, setShown] = useState(progress);
  if (progress && progress !== shown) setShown(progress);

  const [mounted, setMounted] = useState(false);
  const offset = useSharedValue(HIDDEN_Y);
  const visible = !!progress && !hidden;

  useEffect(() => {
    if (!visible) {
      offset.set(withTiming(HIDDEN_Y, { duration: EXIT_MS }));
    }
    const timer = setTimeout(
      () => {
        setMounted(visible);
        if (visible) {
          offset.set(withSpring(0, { damping: 18, stiffness: 180 }));
        }
      },
      visible ? ENTER_DELAY_MS : EXIT_MS,
    );
    return () => clearTimeout(timer);
  }, [visible, offset]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: offset.get() }],
  }));

  if (!mounted || !shown) return null;

  const label =
    shown.total > 1
      ? t("uploads.progress", { current: shown.current, total: shown.total })
      : t("common.uploadingEllipsis");

  const content = (
    <>
      <ProgressRing fraction={shown.fraction} />
      <Text style={[styles.label, { color: theme.colors.onSurface }]}>
        {label}
      </Text>
      <Text style={[styles.percent, { color: theme.colors.onSurfaceVariant }]}>
        {formatPercent(shown.fraction)}
      </Text>
    </>
  );

  return (
    <Host>
      <Animated.View
        pointerEvents="none"
        style={[styles.container, { top }, animatedStyle]}
      >
        <View
          accessible
          accessibilityRole="progressbar"
          accessibilityLabel={label}
          accessibilityValue={{
            min: 0,
            max: 100,
            now: Math.round(shown.fraction * 100),
          }}
        >
          {glassAvailable ? (
            <GlassView style={styles.pill} glassEffectStyle="regular">
              {content}
            </GlassView>
          ) : (
            <View
              style={[
                styles.pill,
                styles.pillSolid,
                {
                  backgroundColor: theme.colors.surface,
                  borderColor: theme.colors.outlineVariant,
                },
              ]}
            >
              {content}
            </View>
          )}
        </View>
      </Animated.View>
    </Host>
  );
}

const styles = StyleSheet.create({
  container: {
    position: "absolute",
    left: 16,
    right: 16,
    alignItems: "center",
    zIndex: 9998,
  },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    height: 44,
    paddingLeft: 12,
    paddingRight: 16,
    borderRadius: 22,
  },
  pillSolid: {
    borderWidth: StyleSheet.hairlineWidth,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 8,
    elevation: 8,
  },
  // El trazo empieza arriba y no a la derecha
  ring: {
    transform: [{ rotate: "-90deg" }],
  },
  label: {
    fontFamily: "Archivo-Medium",
    fontSize: 14,
  },
  // Ancho fijo: la pastilla no baila con cada cifra
  percent: {
    minWidth: 38,
    textAlign: "right",
    fontFamily: "Archivo-Regular",
    fontSize: 14,
    fontVariant: ["tabular-nums"],
  },
});
