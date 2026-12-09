/**
 * Cristal oscuro de visores y cámara
 * Piezas flotantes sobre fotos, vídeos o la cámara, como en Fotos: cristal oscuro en iOS 26+
 * y un fondo oscuro opaco en el resto. Con `visible` a false el cristal se apaga en nativo;
 * nunca se anima su opacidad, solo la del contenido de dentro (`fade`).
 */

import { Ionicons } from "@expo/vector-icons";
import {
  GlassView,
  isGlassEffectAPIAvailable,
  isLiquidGlassAvailable,
} from "expo-glass-effect";
import React from "react";
import {
  Pressable,
  StyleProp,
  StyleSheet,
  View,
  ViewStyle,
} from "react-native";
import Animated, { AnimatedStyle } from "react-native-reanimated";

const glassAvailable = isLiquidGlassAvailable() && isGlassEffectAPIAvailable();

export const VIEWER_BUTTON_SIZE = 44;

interface ViewerGlassProps {
  visible?: boolean;
  fade?: StyleProp<AnimatedStyle<ViewStyle>>;
  style: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}

export function ViewerGlass({
  visible = true,
  fade,
  style,
  contentStyle,
  children,
}: ViewerGlassProps) {
  if (glassAvailable) {
    return (
      <GlassView
        style={style}
        colorScheme="dark"
        isInteractive
        glassEffectStyle={{
          style: visible ? "regular" : "none",
          animate: true,
          animationDuration: 0.2,
        }}
      >
        <Animated.View style={[styles.content, contentStyle, fade]}>
          {children}
        </Animated.View>
      </GlassView>
    );
  }

  return (
    <Animated.View style={[style, styles.solid, fade]}>
      <View style={[styles.content, contentStyle]}>{children}</View>
    </Animated.View>
  );
}

interface ViewerButtonProps {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  visible?: boolean;
  fade?: StyleProp<AnimatedStyle<ViewStyle>>;
  color?: string;
  disabled?: boolean;
}

// Botón redondo de cristal, como los de Fotos y la Cámara (los mismos que el visor del archivo)
export function ViewerButton({
  icon,
  label,
  onPress,
  visible,
  fade,
  color = "#FFFFFF",
  disabled,
}: ViewerButtonProps) {
  return (
    <ViewerGlass visible={visible} fade={fade} style={styles.circle}>
      <Pressable
        onPress={onPress}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ disabled }}
        hitSlop={6}
        style={({ pressed }) => [
          styles.circlePressable,
          { opacity: pressed ? 0.6 : 1 },
        ]}
      >
        <Ionicons name={icon} size={22} color={color} />
      </Pressable>
    </ViewerGlass>
  );
}

const styles = StyleSheet.create({
  content: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
  },
  solid: {
    backgroundColor: "rgba(44,44,46,0.92)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.12)",
  },
  circle: {
    width: VIEWER_BUTTON_SIZE,
    height: VIEWER_BUTTON_SIZE,
    borderRadius: VIEWER_BUTTON_SIZE / 2,
  },
  circlePressable: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
});
