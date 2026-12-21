/**
 * Tipos del carrusel
 * Contratos de ítems, props y renderizado del ParallaxCarousel.
 */

import type { ImageProps } from "expo-image";
import type { ReactNode } from "react";
import type { SharedValue } from "react-native-reanimated";

export interface ParallaxCarouselItem {
  image: ImageProps["source"];
}

export type ParallaxCarouselProps<ItemT extends ParallaxCarouselItem> = {
  data: readonly ItemT[];
  renderItem: (info: { item: ItemT; index: number }) => ReactNode;
  keyExtractor?: (item: ItemT, index: number) => string;
  itemWidth?: number;
  itemHeight?: number;
  spacing?: number;
  parallaxIntensity?: number;
  pagingEnabled?: boolean;
  showHorizontalScrollIndicator?: boolean;
};

export interface ParallaxCarouselItemProps<ItemT extends ParallaxCarouselItem> {
  item: ItemT;
  index: number;
  scrollX: SharedValue<number>;
  renderItem: (info: { item: ItemT; index: number }) => ReactNode;
  itemWidth: number;
  itemHeight: number;
  spacing: number;
  parallaxIntensity: number;
}
