/**
 * Galería del grupo
 * Exploración, subida y reproducción de fotos y vídeos compartidos en el grupo.
 */
import { Ionicons } from "@expo/vector-icons";
import { useEvent } from "expo";
import { BlurTargetView } from "expo-blur";
import {
  GlassView,
  isGlassEffectAPIAvailable,
  isLiquidGlassAvailable,
} from "expo-glass-effect";
import * as Haptics from "expo-haptics";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import {
  useFocusEffect,
  useLocalSearchParams,
  useNavigation,
  useRouter,
} from "expo-router";
import {
  VideoView,
  useVideoPlayer,
  type VideoPlayer,
  type VideoThumbnail,
} from "expo-video";
import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ActivityIndicator,
  Dimensions,
  FlatList,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  StyleProp,
  StyleSheet,
  View,
  ViewStyle,
  useWindowDimensions,
} from "react-native";
import SquircleView from "react-native-fast-squircle";
import { Text, useTheme } from "react-native-paper";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { File, Paths } from "expo-file-system";
import RNShare from "react-native-share";

import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  FadeIn,
  FadeInDown,
  SlideInDown,
  SlideOutDown,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from "react-native-reanimated";

import { useModeration } from "@/components/moderation/useModeration";
import { CircleButton } from "@/components/ui/CircleButton";
import { ConfirmDialog, DialogType } from "@/components/ui/ConfirmDialog";
import { CTAButton } from "@/components/ui/CTAButton";
import { FloatingTopBar, TOP_BAR_HEIGHT } from "@/components/ui/FloatingTopBar";
import { OptionsMenu } from "@/components/ui/OptionsMenu";
import { useSnackbar } from "@/components/ui/SnackbarContext";
import { StepTitle } from "@/components/ui/StepTitle";
import { ZoomableImage } from "@/components/ui/ZoomableImage";
import { ZoomFrame } from "@/components/ui/ZoomFrame";
import { useAuth, useGroup } from "@/hooks";
import { useVideoThumbnail } from "@/hooks/useVideoThumbnail";
import { canProcessMedia } from "@/lib/mediaProcessing";
import { isCached, readCache, writeCache } from "@/lib/queryCache";
import { GALLERY_PAGE_SIZE, galleryService } from "@/services/gallery.service";
import { GalleryImageWithUser } from "@/types/database";
import { getErrorMessage } from "@/lib/errors";
import { formatDate, formatTime as formatClockTime } from "@/lib/format";
import { t } from "@/lib/i18n";

const glassAvailable = isLiquidGlassAvailable() && isGlassEffectAPIAvailable();

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get("window");
const STORAGE_LIMIT_BYTES = 1 * 1024 * 1024 * 1024; // 1 GB

// Cuadrícula como la de Fotos: tres columnas cuadradas con una separación mínima
const GRID_COLUMNS = 3;
const GRID_GAP = 2;

const formatBytes = (bytes: number): string => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 * 1024 * 1024)
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
};

const formatShortDate = (date: string) =>
  formatDate(date, {
    day: "numeric",
    month: "long",
    year: "numeric",
  });

// Muelles de la transición: abrir y cerrar como en Fotos, y volver a su sitio al soltar
const ZOOM_SPRING = { duration: 420, dampingRatio: 0.86 };
const BACK_SPRING = { duration: 350, dampingRatio: 0.9 };

interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

type PreviewSource = { uri: string } | VideoThumbnail;

// Miniatura de cada archivo: la subida con él, la foto original o, en vídeos
// sin miniatura, un fotograma sacado en el móvil
function useMediaPreview(item: GalleryImageWithUser): PreviewSource | null {
  const frame = useVideoThumbnail(
    item.media_type === "video" && !item.thumbnail_url ? item.media_url : null,
  );
  const uri =
    item.thumbnail_url ?? (item.media_type === "image" ? item.media_url : null);
  const uriSource = useMemo(() => (uri ? { uri } : null), [uri]);
  return uriSource ?? frame;
}

// Proporción de cada archivo: por sus columnas o, en los antiguos, al cargar su miniatura
const knownAspects = new Map<string, number>();

const getAspect = (item: GalleryImageWithUser) =>
  item.width && item.height
    ? item.width / item.height
    : (knownAspects.get(item.id) ?? 1);

// Marco del archivo en el visor: la foto ajustada a toda la pantalla; el vídeo, a su reproductor
const getViewerRect = (item: GalleryImageWithUser): Rect => {
  const aspect = getAspect(item);
  const boxHeight =
    item.media_type === "video" ? SCREEN_HEIGHT * 0.7 : SCREEN_HEIGHT;
  const width = Math.min(SCREEN_WIDTH, boxHeight * aspect);
  const height = width / aspect;
  return {
    x: (SCREEN_WIDTH - width) / 2,
    y: (SCREEN_HEIGHT - height) / 2,
    width,
    height,
  };
};

interface GalleryCellProps {
  item: GalleryImageWithUser;
  size: number;
  isSelectionMode: boolean;
  isSelected: boolean;
  /** Abierta en el visor: la foto "sale" de su hueco mientras se ve. */
  isHidden: boolean;
  onPress: (item: GalleryImageWithUser) => void;
  onLongPress: (item: GalleryImageWithUser) => void;
  registerCell: (id: string, node: View | null) => void;
}

const GalleryCell = React.memo<GalleryCellProps>(
  ({
    item,
    size,
    isSelectionMode,
    isSelected,
    isHidden,
    onPress,
    onLongPress,
    registerCell,
  }) => {
    const theme = useTheme();
    const preview = useMediaPreview(item);
    const itemId = item.id;

    const setRef = useCallback(
      (node: View | null) => registerCell(itemId, node),
      [registerCell, itemId],
    );

    const handleLoad = useCallback(
      (event: { source: { width: number; height: number } }) => {
        const { width, height } = event.source;
        if (width > 0 && height > 0) knownAspects.set(itemId, width / height);
      },
      [itemId],
    );
    const isVideo = item.media_type === "video";
    const author = item.uploader?.display_name;
    const kind = author
      ? t(isVideo ? "media.videoOf" : "moderation.photoOf", { name: author })
      : t(isVideo ? "media.video" : "media.photo");
    const label = `${kind}, ${formatShortDate(item.created_at)}`;

    return (
      <Pressable
        ref={setRef}
        onPress={() => onPress(item)}
        onLongPress={() => onLongPress(item)}
        delayLongPress={300}
        accessibilityRole={isSelectionMode ? "checkbox" : "imagebutton"}
        accessibilityLabel={label}
        accessibilityState={
          isSelectionMode ? { checked: isSelected } : undefined
        }
        accessibilityHint={
          isSelectionMode ? undefined : t("gallery.longPressToSelect")
        }
        style={({ pressed }) => [
          {
            width: size,
            height: size,
            backgroundColor: theme.dark
              ? "rgba(255,255,255,0.08)"
              : "rgba(0,0,0,0.05)",
          },
          pressed && styles.cellPressed,
          isHidden && styles.cellHidden,
        ]}
      >
        {preview ? (
          <Image
            source={preview}
            onLoad={handleLoad}
            recyclingKey={item.id}
            cachePolicy="memory-disk"
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            transition={150}
          />
        ) : (
          <View style={styles.cellPlaceholder}>
            <Ionicons
              name="videocam-outline"
              size={26}
              color={theme.colors.onSurfaceVariant}
            />
          </View>
        )}

        {isVideo && (
          <View style={styles.videoBadge}>
            <Ionicons name="play" size={11} color="#FFFFFF" />
          </View>
        )}

        {isSelectionMode && (
          <>
            {isSelected && <View style={styles.selectedDim} />}
            <View
              style={[
                styles.checkCircle,
                isSelected
                  ? { backgroundColor: theme.colors.primary }
                  : styles.checkCircleEmpty,
              ]}
            >
              {isSelected && (
                <Ionicons name="checkmark" size={14} color="#FFFFFF" />
              )}
            </View>
          </>
        )}
      </Pressable>
    );
  },
);

GalleryCell.displayName = "GalleryCell";

// Hueco de la primera carga: la misma rejilla, sin contenido
type GalleryCache = {
  images: GalleryImageWithUser[];
  totalCount: number;
  storageUsed: number;
};

const SkeletonGrid = React.memo(({ size }: { size: number }) => {
  const theme = useTheme();
  const fill = theme.dark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.05)";

  return (
    <Animated.View entering={FadeIn.duration(300)} style={styles.skeletonGrid}>
      {Array.from({ length: GRID_COLUMNS * 4 }).map((_, i) => (
        <View
          key={i}
          style={{ width: size, height: size, backgroundColor: fill }}
        />
      ))}
    </Animated.View>
  );
});

SkeletonGrid.displayName = "SkeletonGrid";

// Espacio usado del límite del grupo, en una tarjeta como las del resto de la app
const StorageCard = React.memo(({ used }: { used: number }) => {
  const theme = useTheme();
  const ratio = Math.min(used / STORAGE_LIMIT_BYTES, 1);
  const tint = ratio > 0.9 ? theme.colors.error : theme.colors.primary;

  return (
    <SquircleView
      style={[
        styles.storageCard,
        {
          backgroundColor: theme.colors.surface,
          borderColor: theme.colors.outlineVariant,
        },
      ]}
      cornerSmoothing={1}
    >
      <View
        accessible
        accessibilityLabel={t("gallery.storageUsed", {
          used: formatBytes(used),
        })}
        style={styles.storageRow}
      >
        <SquircleView
          style={[styles.storageChip, { backgroundColor: `${tint}1F` }]}
          cornerSmoothing={1}
        >
          <Ionicons name="cloud-outline" size={18} color={tint} />
        </SquircleView>
        <Text style={[styles.storageTitle, { color: theme.colors.onSurface }]}>
          {t("gallery.storage")}
        </Text>
        <Text
          style={[
            styles.storageValue,
            { color: theme.colors.onSurfaceVariant },
          ]}
        >
          {formatBytes(used)} de 1 GB
        </Text>
      </View>
      <View
        style={[
          styles.storageTrack,
          {
            backgroundColor: theme.dark
              ? "rgba(255,255,255,0.08)"
              : "rgba(0,0,0,0.05)",
          },
        ]}
      >
        <View
          style={[
            styles.storageFill,
            {
              width: `${Math.max(ratio * 100, used > 0 ? 1 : 0)}%`,
              backgroundColor: tint,
            },
          ]}
        />
      </View>
    </SquircleView>
  );
});

StorageCard.displayName = "StorageCard";

interface SelectionBarProps {
  count: number;
  onShare: () => void;
  onDelete: () => void;
}

// Barra de acciones de la selección: cápsula de cristal en iOS 26+, superficie opaca en el resto
function SelectionBar({ count, onShare, onDelete }: SelectionBarProps) {
  const theme = useTheme();
  const enabled = count > 0;
  const label =
    count === 0
      ? t("gallery.selectPhotos")
      : t("gallery.selectedCount", { count });

  const content = (
    <View style={styles.selectionBarContent}>
      <Pressable
        onPress={onShare}
        disabled={!enabled}
        accessibilityRole="button"
        accessibilityLabel={t("common.share")}
        accessibilityState={{ disabled: !enabled }}
        hitSlop={4}
        style={styles.selectionBarButton}
      >
        <Ionicons
          name="share-outline"
          size={22}
          color={enabled ? theme.colors.primary : theme.colors.outline}
        />
      </Pressable>
      <Text
        accessibilityLiveRegion="polite"
        style={[styles.selectionBarText, { color: theme.colors.onSurface }]}
      >
        {label}
      </Text>
      <Pressable
        onPress={onDelete}
        disabled={!enabled}
        accessibilityRole="button"
        accessibilityLabel={t("common.delete")}
        accessibilityState={{ disabled: !enabled }}
        hitSlop={4}
        style={styles.selectionBarButton}
      >
        <Ionicons
          name="trash-outline"
          size={22}
          color={enabled ? theme.colors.error : theme.colors.outline}
        />
      </Pressable>
    </View>
  );

  if (glassAvailable) {
    return (
      <GlassView style={styles.selectionBar} isInteractive>
        {content}
      </GlassView>
    );
  }

  return (
    <View
      style={[
        styles.selectionBar,
        styles.selectionBarSolid,
        {
          backgroundColor: theme.colors.surface,
          borderColor: theme.colors.outlineVariant,
        },
      ]}
    >
      {content}
    </View>
  );
}

const formatTime = (seconds: number): string => {
  if (!seconds || !isFinite(seconds) || seconds < 0) return "0:00";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, "0")}`;
};

type FadeStyle = ReturnType<typeof useAnimatedStyle<ViewStyle>>;

interface ViewerGlassProps {
  /** Con las barras ocultas el cristal se apaga en nativo; nunca se anima su opacidad. */
  visible: boolean;
  fade: FadeStyle;
  style: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}

// Pieza de cristal oscuro del visor: en iOS 26+ el cristal se enciende y se apaga
// por sí mismo y solo se desvanece lo de dentro; en el resto, un fondo oscuro opaco
function ViewerGlass({
  visible,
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
        <Animated.View style={[styles.viewerGlassContent, contentStyle, fade]}>
          {children}
        </Animated.View>
      </GlassView>
    );
  }

  return (
    <Animated.View style={[style, styles.viewerSolid, fade]}>
      <View style={[styles.viewerGlassContent, contentStyle]}>{children}</View>
    </Animated.View>
  );
}

interface ViewerButtonProps {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  visible: boolean;
  fade: FadeStyle;
  color?: string;
}

// Botón redondo del visor, como los de Fotos
function ViewerButton({
  icon,
  label,
  onPress,
  visible,
  fade,
  color = "#FFFFFF",
}: ViewerButtonProps) {
  return (
    <ViewerGlass visible={visible} fade={fade} style={styles.viewerCircle}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={label}
        hitSlop={6}
        style={styles.viewerCirclePressable}
      >
        <Ionicons name={icon} size={22} color={color} />
      </Pressable>
    </ViewerGlass>
  );
}

// Controles del vídeo que se está viendo: reproducir, tiempo, barra para saltar y sonido
function VideoControls({
  player,
  visible,
  fade,
}: {
  player: VideoPlayer;
  visible: boolean;
  fade: FadeStyle;
}) {
  const { isPlaying } = useEvent(player, "playingChange", {
    isPlaying: player.playing,
    oldIsPlaying: player.playing,
  });
  const { muted } = useEvent(player, "mutedChange", {
    muted: player.muted,
    oldMuted: player.muted,
  });
  const { currentTime } = useEvent(player, "timeUpdate", {
    currentTime: player.currentTime,
    currentLiveTimestamp: null,
    currentOffsetFromLive: null,
    bufferedPosition: 0,
  });

  const [scrubTime, setScrubTime] = useState<number | null>(null);
  const trackWidth = useSharedValue(1);

  useEffect(() => {
    player.timeUpdateEventInterval = 0.25;
  }, [player]);

  const duration = player.duration > 0 ? player.duration : 0;
  const shownTime = scrubTime ?? currentTime;
  const progress = duration > 0 ? Math.min(shownTime / duration, 1) : 0;

  const seekTo = (time: number) => {
    player.currentTime = time;
    setScrubTime(null);
  };

  // Tocar o arrastrar sobre la barra salta a ese punto
  const scrubGesture = Gesture.Pan()
    .minDistance(0)
    .onBegin((e) => {
      const pct = Math.max(0, Math.min(1, e.x / trackWidth.value));
      runOnJS(setScrubTime)(pct * duration);
    })
    .onUpdate((e) => {
      const pct = Math.max(0, Math.min(1, e.x / trackWidth.value));
      runOnJS(setScrubTime)(pct * duration);
    })
    .onFinalize((e) => {
      const pct = Math.max(0, Math.min(1, e.x / trackWidth.value));
      runOnJS(seekTo)(pct * duration);
    });

  return (
    <ViewerGlass
      visible={visible}
      fade={fade}
      style={styles.videoControls}
      contentStyle={styles.videoControlsContent}
    >
      <Pressable
        onPress={() => (isPlaying ? player.pause() : player.play())}
        accessibilityRole="button"
        accessibilityLabel={isPlaying ? t("media.pause") : t("media.play")}
        hitSlop={4}
        style={styles.videoControlButton}
      >
        <Ionicons
          name={isPlaying ? "pause" : "play"}
          size={20}
          color="#FFFFFF"
        />
      </Pressable>

      <Text style={styles.videoTime}>{formatTime(shownTime)}</Text>

      <GestureDetector gesture={scrubGesture}>
        <View
          style={styles.videoTrackHitbox}
          onLayout={(e) => {
            trackWidth.value = Math.max(e.nativeEvent.layout.width, 1);
          }}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={t("media.videoPosition")}
          accessibilityValue={{
            text: t("media.positionOf", {
              current: formatTime(shownTime),
              total: formatTime(duration),
            }),
          }}
        >
          <View style={styles.videoTrack}>
            <View
              style={[styles.videoTrackFill, { width: `${progress * 100}%` }]}
            />
          </View>
          <View
            style={[styles.videoTrackThumb, { left: `${progress * 100}%` }]}
          />
        </View>
      </GestureDetector>

      <Text style={styles.videoTime}>
        -{formatTime(Math.max(duration - shownTime, 0))}
      </Text>

      <Pressable
        onPress={() => {
          player.muted = !muted;
        }}
        accessibilityRole="button"
        accessibilityLabel={muted ? t("media.unmute") : t("media.mute")}
        hitSlop={4}
        style={styles.videoControlButton}
      >
        <Ionicons
          name={muted ? "volume-mute" : "volume-high"}
          size={18}
          color="#FFFFFF"
        />
      </Pressable>
    </ViewerGlass>
  );
}

// Página de vídeo: se reproduce sola al llegar a ella y se pausa al salir.
// Sus controles van en la barra inferior del visor
const VideoPlayerItem = React.memo(
  ({
    url,
    poster,
    isVisible,
    onToggleUI,
    onActivePlayer,
  }: {
    url: string;
    poster: PreviewSource | null;
    isVisible: boolean;
    onToggleUI: (force?: boolean) => void;
    onActivePlayer: React.Dispatch<React.SetStateAction<VideoPlayer | null>>;
  }) => {
    const [isMounted, setIsMounted] = useState(false);

    const player = useVideoPlayer(url, (p) => {
      p.loop = true;
    });

    useEffect(() => {
      let timer: ReturnType<typeof setTimeout>;
      if (isVisible) {
        timer = setTimeout(() => setIsMounted(true), 150);
      } else {
        setIsMounted(false);
      }
      return () => clearTimeout(timer);
    }, [isVisible]);

    useEffect(() => {
      if (!player) return;
      if (isVisible && isMounted) {
        player.play();
        onActivePlayer(player);
        return () => onActivePlayer((p) => (p === player ? null : p));
      }
      player.pause();
    }, [isVisible, isMounted, player, onActivePlayer]);

    return (
      <Pressable
        style={styles.videoWrapper}
        onPress={() => onToggleUI()}
        accessibilityLabel={t("media.video")}
      >
        {/* La miniatura hace de portada mientras el vídeo carga */}
        {poster && (
          <Image
            source={poster}
            style={StyleSheet.absoluteFill}
            contentFit="contain"
          />
        )}

        {isVisible && isMounted && player && (
          <VideoView
            key={url}
            player={player}
            style={styles.viewerVideo}
            contentFit="contain"
            nativeControls={false}
          />
        )}
      </Pressable>
    );
  },
);

VideoPlayerItem.displayName = "VideoPlayerItem";

// Primero en el visor: la foto o el fotograma; un vídeo espera a su reproductor
const ViewerItem = React.memo(
  ({
    item,
    isVisible,
    onToggleUI,
    onActivePlayer,
    onLoad,
    onZoomChange,
  }: {
    item: GalleryImageWithUser;
    isVisible: boolean;
    onToggleUI: (force?: boolean) => void;
    onActivePlayer: React.Dispatch<React.SetStateAction<VideoPlayer | null>>;
    /** La página ya está pintada: el visor puede cambiar la imagen viajera por ella. */
    onLoad: (itemId: string) => void;
    onZoomChange: (zoomed: boolean) => void;
  }) => {
    const preview = useMediaPreview(item);
    const fit = getViewerRect(item);

    return (
      <View style={styles.viewerItemContainer}>
        {item.media_type === "video" ? (
          <VideoPlayerItem
            url={item.media_url}
            poster={preview}
            isVisible={isVisible}
            onToggleUI={onToggleUI}
            onActivePlayer={onActivePlayer}
          />
        ) : (
          <ZoomableImage
            width={SCREEN_WIDTH}
            height={SCREEN_HEIGHT}
            contentWidth={fit.width}
            contentHeight={fit.height}
            onZoomChange={onZoomChange}
            onTap={() => onToggleUI()}
            accessibilityLabel={
              item.uploader
                ? t("moderation.photoOf", { name: item.uploader.display_name })
                : t("media.photo")
            }
          >
            {/* La miniatura, ya en caché por la cuadrícula, se ve al instante mientras llega la foto */}
            <Image
              source={{ uri: item.media_url }}
              placeholder={
                item.thumbnail_url ? { uri: item.thumbnail_url } : undefined
              }
              placeholderContentFit="contain"
              recyclingKey={item.id}
              cachePolicy="memory-disk"
              onLoad={() => onLoad(item.id)}
              style={styles.viewerImage}
              contentFit="contain"
              transition={150}
            />
          </ZoomableImage>
        )}
      </View>
    );
  },
);

ViewerItem.displayName = "ViewerItem";

// Imagen que viaja entre la celda y el visor: recortada como en la cuadrícula y
// entera al llegar, porque el marco ya tiene su proporción
const ZoomImage = React.memo(({ item }: { item: GalleryImageWithUser }) => {
  const preview = useMediaPreview(item);
  const isPhoto = item.media_type === "image";

  return (
    <Image
      source={isPhoto ? { uri: item.media_url } : preview}
      placeholder={isPhoto ? preview : undefined}
      placeholderContentFit="cover"
      recyclingKey={item.id}
      cachePolicy="memory-disk"
      style={StyleSheet.absoluteFill}
      contentFit="cover"
    />
  );
});

ZoomImage.displayName = "ZoomImage";

interface ViewerProps {
  images: GalleryImageWithUser[];
  initialIndex: number;
  /** Celda desde la que se abre, para crecer desde ella; null si no se pudo medir. */
  originRect: Rect | null;
  /** Dónde está ahora la celda de un archivo, para volver a ella al cerrar. */
  getCellRect: (id: string) => Promise<Rect | null>;
  /** El archivo que se está viendo: su celda se oculta mientras tanto. */
  onCurrentChange: (id: string) => void;
  onClose: () => void;
  onShare: (image: GalleryImageWithUser) => void;
  onDelete: (image: GalleryImageWithUser) => void;
  canDelete: (image: GalleryImageWithUser) => boolean;
  /** Opciones para la foto de otra persona: reportarla o bloquear a quien la subió. */
  onOptions: (image: GalleryImageWithUser) => void;
  currentUserId?: string;
}

type ViewerPhase = "opening" | "open" | "closing";

// Se monta al abrir el visor y se desmonta al cerrarlo, así que siempre empieza en el archivo
// tocado. La imagen que viaja entre la celda y el visor está siempre montada con el archivo
// actual: al cerrar ya está pintada y no parpadea
const MediaViewer = React.memo<ViewerProps>(
  ({
    images,
    initialIndex,
    originRect,
    getCellRect,
    onCurrentChange,
    onClose,
    onShare,
    onDelete,
    canDelete,
    onOptions,
    currentUserId,
  }) => {
    const insets = useSafeAreaInsets();
    const [startRect] = useState(() => {
      const item = images[initialIndex];
      return originRect && item
        ? { from: originRect, to: getViewerRect(item) }
        : null;
    });
    const [currentIndex, setCurrentIndex] = useState(initialIndex);
    const [showUI, setShowUI] = useState(true);
    const [isDragging, setIsDragging] = useState(false);
    // Con la foto acercada, deslizar mueve la foto: ni cambia de archivo ni cierra
    const [zoomed, setZoomed] = useState(false);
    // opening: la miniatura crece desde su celda; open: el carrusel; closing: vuelve a su celda
    const [phase, setPhase] = useState<ViewerPhase>(
      startRect ? "opening" : "open",
    );
    // El carrusel se monta al terminar de crecer la miniatura: montarlo a la vez que empieza
    // la animación le roba los primeros fotogramas y se nota un tirón al abrir
    const [listMounted, setListMounted] = useState(!startRect);
    const [activePlayer, setActivePlayer] = useState<VideoPlayer | null>(null);

    // El carrusel se enseña cuando la miniatura ha llegado y la página está pintada
    const openDoneRef = useRef(!startRect);
    const pageLoadedRef = useRef(false);
    const revealedRef = useRef(!startRect);

    // Arrastre para cerrar
    const translateX = useSharedValue(0);
    const translateY = useSharedValue(0);
    const scale = useSharedValue(1);
    // Fondo negro: aparece con la foto y se aclara al arrastrarla
    const backdrop = useSharedValue(0);
    // Contenido de las barras: se desvanece por dentro del cristal
    const ui = useSharedValue(0);
    // Carrusel e imagen viajera: nunca se ven a la vez
    const listOpacity = useSharedValue(startRect ? 0 : 1);
    const zoomOpacity = useSharedValue(startRect ? 1 : 0);
    // Marco de la imagen viajera; mientras el visor está abierto, el del archivo actual
    const initialRect = startRect?.from ?? getViewerRect(images[initialIndex]);
    const zoomX = useSharedValue(initialRect.x);
    const zoomY = useSharedValue(initialRect.y);
    const zoomW = useSharedValue(initialRect.width);
    const zoomH = useSharedValue(initialRect.height);

    // Como en Fotos, las barras se van al arrastrar y durante las transiciones
    const chromeVisible = showUI && phase === "open" && !isDragging;

    const reveal = useCallback(() => {
      if (revealedRef.current || !openDoneRef.current || !pageLoadedRef.current)
        return;
      revealedRef.current = true;
      listOpacity.set(1);
      // Un par de fotogramas después, para que la página ya esté en pantalla
      zoomOpacity.set(withDelay(48, withTiming(0, { duration: 0 })));
      setPhase("open");
    }, [listOpacity, zoomOpacity]);

    const finishOpen = useCallback(() => {
      openDoneRef.current = true;
      setListMounted(true);
      reveal();
      // Si la foto o el vídeo tardan, se enseña el carrusel igualmente con su miniatura
      setTimeout(() => {
        pageLoadedRef.current = true;
        reveal();
      }, 350);
    }, [reveal]);

    const handlePageLoad = useCallback(
      (itemId: string) => {
        if (itemId !== images[initialIndex]?.id) return;
        pageLoadedRef.current = true;
        reveal();
      },
      [images, initialIndex, reveal],
    );

    // Antes de pintar: la miniatura empieza a crecer en el mismo fotograma en que se abre
    useLayoutEffect(() => {
      if (!startRect) {
        backdrop.set(withTiming(1, { duration: 200 }));
        return;
      }
      const { to } = startRect;
      backdrop.set(withTiming(1, { duration: 250 }));
      zoomX.set(withSpring(to.x, ZOOM_SPRING));
      zoomY.set(withSpring(to.y, ZOOM_SPRING));
      zoomW.set(withSpring(to.width, ZOOM_SPRING));
      zoomH.set(
        withSpring(to.height, ZOOM_SPRING, (finished) => {
          if (finished) runOnJS(finishOpen)();
        }),
      );
    }, [startRect, backdrop, zoomX, zoomY, zoomW, zoomH, finishOpen]);

    useEffect(() => {
      ui.set(withTiming(chromeVisible ? 1 : 0, { duration: 200 }));
    }, [chromeVisible, ui]);

    // Vuelve a su celda desde donde esté ahora, también a medio arrastre
    const beginClose = useCallback(async () => {
      if (phase === "closing") return;

      const item = images[currentIndex] ?? images[0];
      if (!item) {
        onClose();
        return;
      }

      const base = getViewerRect(item);
      const s = scale.get();
      const centerX = base.x + base.width / 2 + translateX.get();
      const centerY = base.y + base.height / 2 + translateY.get();

      // La imagen viajera ya muestra este archivo: se coloca donde está la página y se cambian
      zoomX.set(centerX - (base.width * s) / 2);
      zoomY.set(centerY - (base.height * s) / 2);
      zoomW.set(base.width * s);
      zoomH.set(base.height * s);
      zoomOpacity.set(1);
      listOpacity.set(0);
      setPhase("closing");

      const to = await getCellRect(item.id);
      backdrop.set(withTiming(0, { duration: 250 }));

      if (to) {
        zoomX.set(withSpring(to.x, ZOOM_SPRING));
        zoomY.set(withSpring(to.y, ZOOM_SPRING));
        zoomW.set(withSpring(to.width, ZOOM_SPRING));
        zoomH.set(
          withSpring(to.height, ZOOM_SPRING, (finished) => {
            if (finished) runOnJS(onClose)();
          }),
        );
      } else {
        // Su celda no está a la vista: se aleja hacia abajo y se desvanece
        zoomY.set(withTiming(zoomY.get() + 80, { duration: 220 }));
        zoomOpacity.set(
          withTiming(0, { duration: 220 }, (finished) => {
            if (finished) runOnJS(onClose)();
          }),
        );
      }
    }, [
      phase,
      images,
      currentIndex,
      onClose,
      getCellRect,
      scale,
      translateX,
      translateY,
      backdrop,
      listOpacity,
      zoomX,
      zoomY,
      zoomW,
      zoomH,
      zoomOpacity,
    ]);

    // Al pasar de archivo: se oculta su celda y la imagen viajera pasa a él, oculta,
    // para tenerla lista al cerrar
    const handleScrollEnd = (
      event: NativeSyntheticEvent<NativeScrollEvent>,
    ) => {
      const index = Math.round(
        event.nativeEvent.contentOffset.x / SCREEN_WIDTH,
      );
      const item = images[index];
      if (!item || index === currentIndex) return;
      setCurrentIndex(index);
      onCurrentChange(item.id);
      const rect = getViewerRect(item);
      zoomX.set(rect.x);
      zoomY.set(rect.y);
      zoomW.set(rect.width);
      zoomH.set(rect.height);
    };

    // Como en Fotos: la foto sigue al dedo, encoge al bajar y el fondo se aclara
    const panGesture = Gesture.Pan()
      .enabled(phase === "open" && !zoomed)
      .maxPointers(1)
      .activeOffsetY([-10, 10])
      .failOffsetX([-20, 20])
      .onStart(() => {
        runOnJS(setIsDragging)(true);
      })
      .onUpdate((event) => {
        translateX.set(event.translationX);
        translateY.set(event.translationY);
        const down = Math.max(event.translationY, 0);
        scale.set(Math.max(0.6, 1 - down / (SCREEN_HEIGHT * 1.2)));
        backdrop.set(
          Math.max(
            0,
            1 - Math.abs(event.translationY) / (SCREEN_HEIGHT * 0.35),
          ),
        );
      })
      .onEnd((event) => {
        if (event.translationY > 100 || event.velocityY > 800) {
          runOnJS(beginClose)();
        } else {
          translateX.set(withSpring(0, BACK_SPRING));
          translateY.set(withSpring(0, BACK_SPRING));
          scale.set(withSpring(1, BACK_SPRING));
          backdrop.set(withTiming(1, { duration: 200 }));
          runOnJS(setIsDragging)(false);
        }
      });

    const listStyle = useAnimatedStyle(() => ({
      opacity: listOpacity.get(),
      transform: [
        { translateX: translateX.get() },
        { translateY: translateY.get() },
        { scale: scale.get() },
      ],
    }));

    const backdropStyle = useAnimatedStyle(() => ({
      opacity: backdrop.get(),
    }));

    const fade = useAnimatedStyle(() => ({ opacity: ui.get() }));

    const toggleUI = useCallback(
      (force?: boolean) =>
        setShowUI((prev) => (force !== undefined ? force : !prev)),
      [],
    );

    const renderPage = useCallback(
      ({ item, index }: { item: GalleryImageWithUser; index: number }) => (
        <ViewerItem
          item={item}
          isVisible={index === currentIndex && phase === "open"}
          onToggleUI={toggleUI}
          onActivePlayer={setActivePlayer}
          onLoad={handlePageLoad}
          onZoomChange={setZoomed}
        />
      ),
      [currentIndex, phase, toggleUI, handlePageLoad],
    );

    if (images.length === 0) return null;

    const currentImage = images[currentIndex] || images[0];
    const isOwn = currentImage.uploaded_by === currentUserId;
    const hasDeletePermission = canDelete(currentImage);
    const isVideo = currentImage.media_type === "video";
    const kind = isVideo ? t("media.video") : t("media.photo");
    const date = new Date(currentImage.created_at);
    const dateText = formatDate(date, {
      day: "numeric",
      month: "long",
      year: "numeric",
    });
    const timeText = formatClockTime(date);
    const base = getViewerRect(currentImage);

    return (
      <View style={[StyleSheet.absoluteFill, styles.viewer]}>
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            styles.viewerBackdrop,
            backdropStyle,
          ]}
        />

        {listMounted && (
          <GestureDetector gesture={panGesture}>
            <Animated.View style={[styles.viewerList, listStyle]}>
              <FlatList
                data={images}
                horizontal
                pagingEnabled
                scrollEnabled={phase === "open" && !zoomed}
                showsHorizontalScrollIndicator={false}
                keyExtractor={(item) => item.id}
                onMomentumScrollEnd={handleScrollEnd}
                getItemLayout={(data, index) => ({
                  length: SCREEN_WIDTH,
                  offset: SCREEN_WIDTH * index,
                  index,
                })}
                initialScrollIndex={
                  initialIndex >= 0 && initialIndex < images.length
                    ? initialIndex
                    : 0
                }
                // Solo el archivo actual y sus vecinos: cada página carga una foto entera o un reproductor
                initialNumToRender={1}
                maxToRenderPerBatch={2}
                windowSize={3}
                renderItem={renderPage}
              />
            </Animated.View>
          </GestureDetector>
        )}

        {/* Imagen viajera, solo con transformaciones: así la animación no recalcula el diseño */}
        <ZoomFrame
          x={zoomX}
          y={zoomY}
          width={zoomW}
          height={zoomH}
          opacity={zoomOpacity}
          baseWidth={base.width}
          baseHeight={base.height}
        >
          <ZoomImage item={currentImage} />
        </ZoomFrame>

        {/* Arriba: volver, quién y cuándo, y más opciones */}
        <View
          style={[styles.viewerTop, { paddingTop: insets.top + 6 }]}
          pointerEvents={chromeVisible ? "box-none" : "none"}
        >
          <ViewerButton
            icon="chevron-back"
            label={t("common.close")}
            onPress={beginClose}
            visible={chromeVisible}
            fade={fade}
          />

          <ViewerGlass
            visible={chromeVisible}
            fade={fade}
            style={styles.viewerTitle}
            contentStyle={styles.viewerTitleContent}
          >
            <View
              accessible
              accessibilityRole="header"
              accessibilityLabel={
                currentImage.uploader
                  ? t("gallery.viewerTitleBy", {
                      kind,
                      name: currentImage.uploader.display_name,
                      date: dateText,
                      time: timeText,
                    })
                  : t("gallery.viewerTitle", {
                      kind,
                      date: dateText,
                      time: timeText,
                    })
              }
              style={styles.viewerTitleContent}
            >
              <Text numberOfLines={1} style={styles.viewerTitleMain}>
                {currentImage.uploader?.display_name ?? kind}
              </Text>
              <Text numberOfLines={1} style={styles.viewerTitleSub}>
                {dateText} · {timeText}
              </Text>
            </View>
          </ViewerGlass>

          {isOwn ? (
            <View style={styles.viewerCircle} />
          ) : (
            <ViewerButton
              icon="ellipsis-horizontal"
              label={t("moderation.reportOrBlock")}
              onPress={() => onOptions(currentImage)}
              visible={chromeVisible}
              fade={fade}
            />
          )}
        </View>

        {/* Abajo: pie de foto, controles del vídeo y acciones */}
        <View
          style={[
            styles.viewerBottom,
            { paddingBottom: Math.max(insets.bottom, 12) + 4 },
          ]}
          pointerEvents={chromeVisible ? "box-none" : "none"}
        >
          {currentImage.caption ? (
            <Animated.Text style={[styles.viewerCaption, fade]}>
              {currentImage.caption}
            </Animated.Text>
          ) : null}

          {isVideo && activePlayer && (
            <VideoControls
              key={currentImage.id}
              player={activePlayer}
              visible={chromeVisible}
              fade={fade}
            />
          )}

          <View style={styles.viewerToolbar}>
            <ViewerButton
              icon="share-outline"
              label={t("common.share")}
              onPress={() => onShare(currentImage)}
              visible={chromeVisible}
              fade={fade}
            />

            <ViewerGlass
              visible={chromeVisible}
              fade={fade}
              style={styles.viewerInfo}
              contentStyle={styles.viewerInfoContent}
            >
              <Text style={styles.viewerInfoText}>
                {currentIndex + 1} de {images.length}
                {currentImage.file_size
                  ? ` · ${formatBytes(currentImage.file_size)}`
                  : ""}
              </Text>
            </ViewerGlass>

            {hasDeletePermission ? (
              <ViewerButton
                icon="trash-outline"
                label={t("common.delete")}
                onPress={() => onDelete(currentImage)}
                visible={chromeVisible}
                fade={fade}
                color="#FF453A"
              />
            ) : (
              <View style={styles.viewerCircle} />
            )}
          </View>
        </View>
      </View>
    );
  },
);

MediaViewer.displayName = "MediaViewer";

export default function GalleryScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const theme = useTheme();
  const { width: windowWidth } = useWindowDimensions();
  const { showSnackbar } = useSnackbar();
  const { user } = useAuth();

  const { group, isAdmin } = useGroup(id);

  const canUploadGallery =
    isAdmin || (group?.settings?.allow_member_upload_gallery ?? true);

  const cellSize = Math.floor(
    (windowWidth - GRID_GAP * (GRID_COLUMNS - 1)) / GRID_COLUMNS,
  );

  // La primera página y los totales se guardan para abrir la galería al momento
  const cacheKey = `gallery:${id}`;
  const cached = readCache<GalleryCache>(cacheKey);
  const [allImages, setImages] = useState<GalleryImageWithUser[]>(
    () => cached?.images ?? [],
  );
  const [isLoading, setIsLoading] = useState(() => !isCached(cacheKey));
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const loadingMoreRef = useRef(false);
  const [uploadProgress, setUploadProgress] = useState<{
    done: number;
    total: number;
  } | null>(null);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(() =>
    cached ? cached.images.length >= GALLERY_PAGE_SIZE : true,
  );
  const [totalCount, setTotalCount] = useState(() => cached?.totalCount ?? 0);

  const [viewerInitialIndex, setViewerInitialIndex] = useState(0);
  const [viewerVisible, setViewerVisible] = useState(false);
  const [viewerOrigin, setViewerOrigin] = useState<Rect | null>(null);
  // Celda del archivo abierto en el visor, oculta mientras tanto
  const [hiddenId, setHiddenId] = useState<string | null>(null);
  const cellRefs = useRef(new Map<string, View>());
  const [storageUsed, setStorageUsed] = useState(
    () => cached?.storageUsed ?? 0,
  );

  useEffect(() => {
    if (isLoading) return;
    writeCache<GalleryCache>(cacheKey, {
      images: allImages.slice(0, GALLERY_PAGE_SIZE),
      totalCount,
      storageUsed,
    });
  }, [cacheKey, isLoading, allImages, totalCount, storageUsed]);

  const [isSelectionMode, setIsSelectionMode] = useState(false);
  const [selectedImageIds, setSelectedImageIds] = useState<string[]>([]);

  const [confirmDialog, setConfirmDialog] = useState<{
    visible: boolean;
    title: string;
    message: string;
    onConfirm: () => void;
    type?: DialogType;
  }>({
    visible: false,
    title: "",
    message: "",
    onConfirm: () => {},
    type: "confirm",
  });

  const navigation = useNavigation();
  const backgroundRef = useRef(null);

  const { openReport, confirmBlock, blockedIds, moderationElement } =
    useModeration(backgroundRef);

  // Las fotos de usuarios bloqueados no se muestran
  const images = useMemo(
    () => allImages.filter((img) => !blockedIds.has(img.uploaded_by)),
    [allImages, blockedIds],
  );

  // La foto del menú se conserva mientras la hoja se cierra
  const [optionsImage, setOptionsImage] = useState<GalleryImageWithUser | null>(
    null,
  );
  const [optionsVisible, setOptionsVisible] = useState(false);

  const handleImageOptions = useCallback((image: GalleryImageWithUser) => {
    setOptionsImage(image);
    setOptionsVisible(true);
  }, []);

  const optionsName =
    optionsImage?.uploader?.display_name ?? t("moderation.thisUser");

  useEffect(() => {
    const parent = navigation.getParent();
    if (parent) {
      parent.setOptions({ tabBarStyle: { display: "none" } });
    }
    return () => {
      if (parent) {
        parent.setOptions({ tabBarStyle: undefined });
      }
    };
  }, [navigation]);

  // Con el visor abierto, deslizar hacia la derecha pasa a la foto anterior: el gesto
  // de volver atrás de iOS, que en iOS 26 vale desde cualquier punto, lo tomaba por salir
  useEffect(() => {
    navigation.setOptions({ gestureEnabled: !viewerVisible });
  }, [navigation, viewerVisible]);

  // La primera página trae también el total y el espacio usado. Al volver a la
  // pantalla se recarga sin el esqueleto, que solo sale en la primera carga
  const fetchImages = useCallback(
    async (pageNum: number, append: boolean) => {
      if (!id) return;
      try {
        const [imageData, summary] = await Promise.all([
          galleryService.getGroupImages(id, pageNum),
          pageNum === 0
            ? Promise.all([
                galleryService.getStorageUsed(id),
                galleryService.getImageCount(id),
              ])
            : Promise.resolve(null),
        ]);

        setImages((prev) => {
          if (!append) return imageData;
          const known = new Set(prev.map((img) => img.id));
          return [...prev, ...imageData.filter((img) => !known.has(img.id))];
        });
        if (summary) {
          setStorageUsed(summary[0]);
          setTotalCount(summary[1]);
        }
        setPage(pageNum);
        setHasMore(imageData.length >= GALLERY_PAGE_SIZE);
      } catch {
        showSnackbar(t("gallery.loadFailed"), "error");
      } finally {
        setIsLoading(false);
      }
    },
    [id, showSnackbar],
  );

  useFocusEffect(
    useCallback(() => {
      fetchImages(0, false);
    }, [fetchImages]),
  );

  const loadMore = useCallback(async () => {
    if (!hasMore || isLoading || loadingMoreRef.current) return;
    loadingMoreRef.current = true;
    setIsLoadingMore(true);
    await fetchImages(page + 1, true);
    loadingMoreRef.current = false;
    setIsLoadingMore(false);
  }, [hasMore, isLoading, page, fetchImages]);

  const handleUpload = useCallback(async () => {
    if (!canUploadGallery) {
      showSnackbar(t("gallery.onlyAdminsUpload"), "info");
      return;
    }
    let uploaded = false;
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images", "videos"],
        allowsMultipleSelection: true,
        // Con el procesado en el móvil la compresión se hace una sola vez, al subir
        quality: canProcessMedia ? 1 : 0.8,
        selectionLimit: 10,
      });

      if (result.canceled || result.assets.length === 0) return;

      const assets = result.assets.map((a) => ({
        uri: a.uri,
        type: a.type,
        width: a.width,
        height: a.height,
      }));

      setUploadProgress({ done: 0, total: assets.length });
      uploaded = true;

      await galleryService.uploadMultipleMedia(id as string, assets, (done) =>
        setUploadProgress({ done, total: assets.length }),
      );

      showSnackbar(
        `${assets.length} ${assets.length === 1 ? "archivo subido" : "archivos subidos"}`,
        "success",
      );
    } catch (error: any) {
      showSnackbar(getErrorMessage(error, t("gallery.uploadFailed")), "error");
    } finally {
      setUploadProgress(null);
      // También tras un fallo: los que llegaron a subirse ya están en el grupo
      if (uploaded) await fetchImages(0, false);
    }
  }, [id, showSnackbar, fetchImages, canUploadGallery]);

  const removeFromList = useCallback((removed: GalleryImageWithUser[]) => {
    const ids = new Set(removed.map((img) => img.id));
    setImages((prev) => prev.filter((img) => !ids.has(img.id)));
    setTotalCount((count) => Math.max(0, count - removed.length));
    setStorageUsed((used) =>
      Math.max(
        0,
        used - removed.reduce((sum, img) => sum + (img.file_size || 0), 0),
      ),
    );
  }, []);

  const closeViewer = useCallback(() => {
    setViewerVisible(false);
    setHiddenId(null);
  }, []);

  const handleDelete = useCallback(
    async (image: GalleryImageWithUser) => {
      const isVideo = image.media_type === "video";
      setConfirmDialog({
        visible: true,
        title: isVideo ? t("gallery.deleteVideo") : t("gallery.deletePhoto"),
        message: isVideo
          ? t("gallery.deleteVideoConfirm")
          : t("gallery.deletePhotoConfirm"),
        type: "error",
        onConfirm: async () => {
          try {
            await galleryService.deleteImage(image);
            removeFromList([image]);
            closeViewer();
            showSnackbar(
              isVideo ? t("gallery.videoDeleted") : t("gallery.photoDeleted"),
              "success",
            );
          } catch {
            showSnackbar(t("common.deleteFailed"), "error");
          }
        },
      });
    },
    [showSnackbar, removeFromList, closeViewer],
  );

  const canDeleteImage = useCallback(
    (image: GalleryImageWithUser) => {
      return image.uploaded_by === user?.id || isAdmin;
    },
    [user, isAdmin],
  );

  const registerCell = useCallback((imageId: string, node: View | null) => {
    if (node) cellRefs.current.set(imageId, node);
    else cellRefs.current.delete(imageId);
  }, []);

  // Posición en pantalla de una celda; null si no está montada o no se ve
  const getCellRect = useCallback(
    (imageId: string) =>
      new Promise<Rect | null>((resolve) => {
        const node = cellRefs.current.get(imageId);
        if (!node) {
          resolve(null);
          return;
        }
        node.measureInWindow((x, y, width, height) => {
          const onScreen = width > 0 && y + height > 0 && y < SCREEN_HEIGHT;
          resolve(onScreen ? { x, y, width, height } : null);
        });
      }),
    [],
  );

  const openViewer = useCallback(
    async (image: GalleryImageWithUser) => {
      const index = images.findIndex((img) => img.id === image.id);
      const origin = await getCellRect(image.id);
      setViewerOrigin(origin);
      setViewerInitialIndex(index >= 0 ? index : 0);
      setHiddenId(image.id);
      setViewerVisible(true);
    },
    [images, getCellRect],
  );

  const startSelection = useCallback(() => {
    setIsSelectionMode(true);
    setSelectedImageIds([]);
  }, []);

  const exitSelection = useCallback(() => {
    setIsSelectionMode(false);
    setSelectedImageIds([]);
  }, []);

  const handleToggleSelect = useCallback((imageId: string) => {
    Haptics.selectionAsync();
    setSelectedImageIds((prev) =>
      prev.includes(imageId)
        ? prev.filter((id) => id !== imageId)
        : [...prev, imageId],
    );
  }, []);

  const handleCellPress = useCallback(
    (image: GalleryImageWithUser) => {
      if (isSelectionMode) handleToggleSelect(image.id);
      else openViewer(image);
    },
    [isSelectionMode, handleToggleSelect, openViewer],
  );

  // Mantener pulsado empieza la selección con esa foto ya marcada
  const handleCellLongPress = useCallback(
    (image: GalleryImageWithUser) => {
      if (isSelectionMode) {
        handleToggleSelect(image.id);
        return;
      }
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      setIsSelectionMode(true);
      setSelectedImageIds([image.id]);
    },
    [isSelectionMode, handleToggleSelect],
  );

  // Descarga los originales a la caché y abre la hoja de compartir del sistema
  const shareMedia = useCallback(
    async (filesToShare: GalleryImageWithUser[]) => {
      showSnackbar(t("gallery.preparingShare"), "info");

      const localFileUris = await Promise.all(
        filesToShare.map(async (img) => {
          const ext =
            img.media_url.split(".").pop()?.split("?")[0] ||
            (img.media_type === "video" ? "mp4" : "jpg");
          const fileName = `share_${img.id}.${ext}`;

          const localFile = new File(Paths.cache, fileName);

          if (!localFile.exists) {
            await File.downloadFileAsync(img.media_url, localFile);
          }

          return localFile.uri;
        }),
      );

      await RNShare.open({
        urls: localFileUris,
        type: "*/*",
        title: t("gallery.shareTitle"),
        failOnCancel: false,
      });
    },
    [showSnackbar],
  );

  const handleShareOne = useCallback(
    async (image: GalleryImageWithUser) => {
      try {
        await shareMedia([image]);
      } catch {
        showSnackbar(t("gallery.shareOneFailed"), "error");
      }
    },
    [shareMedia, showSnackbar],
  );

  const handleShareSelected = async () => {
    if (selectedImageIds.length === 0) return;

    const filesToShare = images.filter((img) =>
      selectedImageIds.includes(img.id),
    );

    try {
      await shareMedia(filesToShare);
      exitSelection();
    } catch {
      showSnackbar(t("gallery.shareManyFailed"), "error");
    }
  };

  const handleDeleteSelected = () => {
    if (selectedImageIds.length === 0) return;

    const count = selectedImageIds.length;
    setConfirmDialog({
      visible: true,
      title: t("gallery.deleteSelection"),
      message: t("gallery.deleteSelectionConfirm", { count }),
      type: "error",
      onConfirm: async () => {
        const toDelete = images.filter((img) =>
          selectedImageIds.includes(img.id),
        );
        const unauthorized = toDelete.filter((img) => !canDeleteImage(img));

        if (unauthorized.length > 0) {
          setConfirmDialog({
            visible: true,
            title: t("common.notice"),
            message: t("gallery.deleteOnlyOwn"),
            type: "warning",
            onConfirm: () => {},
          });
          return;
        }

        const deleted: GalleryImageWithUser[] = [];
        try {
          for (const img of toDelete) {
            await galleryService.deleteImage(img);
            deleted.push(img);
          }
          showSnackbar(
            `${deleted.length} ${deleted.length === 1 ? "archivo eliminado" : "archivos eliminados"}`,
            "success",
          );
        } catch {
          showSnackbar(t("common.deleteFailed"), "error");
        } finally {
          removeFromList(deleted);
          exitSelection();
        }
      },
    });
  };

  const selectedSet = useMemo(
    () => new Set(selectedImageIds),
    [selectedImageIds],
  );

  const renderCell = useCallback(
    ({ item }: { item: GalleryImageWithUser }) => (
      <GalleryCell
        item={item}
        size={cellSize}
        isSelectionMode={isSelectionMode}
        isSelected={selectedSet.has(item.id)}
        isHidden={item.id === hiddenId}
        onPress={handleCellPress}
        onLongPress={handleCellLongPress}
        registerCell={registerCell}
      />
    ),
    [
      cellSize,
      isSelectionMode,
      selectedSet,
      hiddenId,
      handleCellPress,
      handleCellLongPress,
      registerCell,
    ],
  );

  const subtitle =
    totalCount > 0
      ? t("gallery.sharedCount", { count: totalCount })
      : t("gallery.subtitleEmpty");

  const listHeader = (
    <View style={{ paddingTop: insets.top + TOP_BAR_HEIGHT }}>
      <StepTitle
        main={t("gallery.titleMain")}
        accent={t("gallery.titleAccent")}
        subtitle={subtitle}
      />
      <StorageCard used={storageUsed} />
    </View>
  );

  const listEmpty = isLoading ? (
    <SkeletonGrid size={cellSize} />
  ) : (
    <Animated.View
      entering={FadeInDown.duration(400)}
      style={styles.emptyContainer}
    >
      <SquircleView
        style={[
          styles.emptyCard,
          {
            backgroundColor: theme.colors.surface,
            borderColor: theme.colors.outlineVariant,
          },
        ]}
        cornerSmoothing={1}
      >
        <SquircleView
          style={[
            styles.emptyChip,
            { backgroundColor: `${theme.colors.primary}1F` },
          ]}
          cornerSmoothing={1}
        >
          <Ionicons
            name="images-outline"
            size={32}
            color={theme.colors.primary}
          />
        </SquircleView>
        <Text
          accessibilityRole="header"
          style={[styles.emptyTitle, { color: theme.colors.onSurface }]}
        >
          {t("gallery.empty.title")}
        </Text>
        <Text
          style={[
            styles.emptySubtitle,
            { color: theme.colors.onSurfaceVariant },
          ]}
        >
          {canUploadGallery
            ? t("gallery.empty.canUpload")
            : t("gallery.empty.cannotUpload")}
        </Text>
        {canUploadGallery && (
          <CTAButton
            title={t("gallery.upload")}
            iconName="add"
            onPress={handleUpload}
            style={styles.emptyButton}
          />
        )}
      </SquircleView>
    </Animated.View>
  );

  const topBarActions = isSelectionMode ? (
    <CircleButton
      icon="close"
      label={t("gallery.endSelection")}
      onPress={exitSelection}
    />
  ) : (
    <View style={styles.topBarActions}>
      {images.length > 0 && (
        <CircleButton
          icon="checkmark-circle-outline"
          label={t("common.select")}
          onPress={startSelection}
        />
      )}
      {canUploadGallery && (
        <CircleButton
          icon="add"
          label={t("gallery.uploadPhotosOrVideos")}
          onPress={handleUpload}
        />
      )}
    </View>
  );

  return (
    <>
      <BlurTargetView
        ref={backgroundRef}
        style={[styles.container, { backgroundColor: theme.colors.background }]}
      >
        <FlatList
          data={isLoading ? [] : images}
          keyExtractor={(item) => item.id}
          renderItem={renderCell}
          numColumns={GRID_COLUMNS}
          columnWrapperStyle={styles.gridRow}
          ItemSeparatorComponent={GridSeparator}
          ListHeaderComponent={listHeader}
          ListEmptyComponent={listEmpty}
          ListFooterComponent={
            isLoadingMore ? (
              <ActivityIndicator
                color={theme.colors.primary}
                style={styles.footerLoader}
              />
            ) : null
          }
          extraData={renderCell}
          onEndReached={loadMore}
          onEndReachedThreshold={0.8}
          contentContainerStyle={{
            paddingBottom: insets.bottom + (isSelectionMode ? 100 : 32),
          }}
          showsVerticalScrollIndicator={false}
          initialNumToRender={GRID_COLUMNS * 6}
          windowSize={7}
        />

        <FloatingTopBar onBack={() => router.back()} right={topBarActions} />

        {isSelectionMode && (
          <Animated.View
            entering={SlideInDown.duration(250)}
            exiting={SlideOutDown.duration(200)}
            style={[styles.selectionBarWrapper, { bottom: insets.bottom + 12 }]}
            pointerEvents="box-none"
          >
            <SelectionBar
              count={selectedImageIds.length}
              onShare={handleShareSelected}
              onDelete={handleDeleteSelected}
            />
          </Animated.View>
        )}

        {uploadProgress && (
          <View style={styles.uploadOverlay}>
            <SquircleView
              style={[
                styles.uploadOverlayCard,
                { backgroundColor: theme.colors.surface },
              ]}
              cornerSmoothing={1}
            >
              <ActivityIndicator size="large" color={theme.colors.primary} />
              <Text
                accessibilityLiveRegion="polite"
                style={[
                  styles.uploadOverlayText,
                  { color: theme.colors.onSurface },
                ]}
              >
                {uploadProgress.total > 1
                  ? t("gallery.uploadingProgress", {
                      current: Math.min(
                        uploadProgress.done + 1,
                        uploadProgress.total,
                      ),
                      total: uploadProgress.total,
                    })
                  : t("common.uploadingEllipsis")}
              </Text>
            </SquircleView>
          </View>
        )}
      </BlurTargetView>

      {viewerVisible && (
        <MediaViewer
          images={images}
          initialIndex={viewerInitialIndex}
          originRect={viewerOrigin}
          getCellRect={getCellRect}
          onCurrentChange={setHiddenId}
          onClose={closeViewer}
          onShare={handleShareOne}
          onDelete={handleDelete}
          canDelete={canDeleteImage}
          onOptions={handleImageOptions}
          currentUserId={user?.id}
        />
      )}

      <OptionsMenu
        visible={optionsVisible}
        title={t("moderation.photoOf", { name: optionsName })}
        options={
          optionsImage
            ? [
                {
                  label: t("moderation.reportPhoto"),
                  icon: "flag-outline",
                  action: () =>
                    openReport({
                      contentType: "gallery_image",
                      contentId: optionsImage.id,
                      userId: optionsImage.uploaded_by,
                      userName: optionsName,
                      groupId: optionsImage.group_id,
                    }),
                },
                {
                  label: t("moderation.blockName", { name: optionsName }),
                  icon: "ban-outline",
                  isDestructive: true,
                  action: () => {
                    closeViewer();
                    confirmBlock(optionsImage.uploaded_by, optionsName);
                  },
                },
              ]
            : []
        }
        onDismiss={() => setOptionsVisible(false)}
        blurTarget={backgroundRef}
      />

      {moderationElement}

      <ConfirmDialog
        visible={confirmDialog.visible}
        title={confirmDialog.title}
        message={confirmDialog.message}
        type={confirmDialog.type}
        onConfirm={confirmDialog.onConfirm}
        onCancel={() =>
          setConfirmDialog((prev) => ({ ...prev, visible: false }))
        }
        confirmText={t("common.accept")}
        cancelText={t("common.cancel")}
        blurTargetRef={backgroundRef}
      />
    </>
  );
}

const GridSeparator = () => <View style={styles.gridSeparator} />;

const styles = StyleSheet.create({
  container: { flex: 1 },

  topBarActions: { flexDirection: "row", gap: 10 },

  storageCard: {
    marginHorizontal: 24,
    marginTop: 6,
    marginBottom: 20,
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 14,
    gap: 12,
  },
  storageRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  storageChip: {
    width: 34,
    height: 34,
    borderRadius: 11,
    justifyContent: "center",
    alignItems: "center",
  },
  storageTitle: { flex: 1, fontFamily: "Archivo-SemiBold", fontSize: 15 },
  storageValue: { fontFamily: "Archivo-Medium", fontSize: 13 },
  storageTrack: { height: 6, borderRadius: 3, overflow: "hidden" },
  storageFill: { height: "100%", borderRadius: 3 },

  gridRow: { gap: GRID_GAP },
  gridSeparator: { height: GRID_GAP },
  skeletonGrid: { flexDirection: "row", flexWrap: "wrap", gap: GRID_GAP },
  footerLoader: { marginVertical: 20 },

  cellPressed: { opacity: 0.8 },
  cellHidden: { opacity: 0 },
  cellPlaceholder: {
    ...StyleSheet.absoluteFill,
    justifyContent: "center",
    alignItems: "center",
  },
  videoBadge: {
    position: "absolute",
    left: 6,
    bottom: 6,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: "rgba(0,0,0,0.45)",
    justifyContent: "center",
    alignItems: "center",
    paddingLeft: 2,
  },
  selectedDim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "rgba(0,0,0,0.25)",
  },
  checkCircle: {
    position: "absolute",
    right: 6,
    bottom: 6,
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: "#FFFFFF",
    justifyContent: "center",
    alignItems: "center",
  },
  checkCircleEmpty: { backgroundColor: "rgba(0,0,0,0.15)" },

  selectionBarWrapper: { position: "absolute", left: 24, right: 24 },
  selectionBar: { height: 56, borderRadius: 28 },
  selectionBarSolid: {
    borderWidth: StyleSheet.hairlineWidth,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.12,
    shadowRadius: 12,
    elevation: 8,
  },
  selectionBarContent: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 6,
  },
  selectionBarButton: {
    width: 44,
    height: 44,
    justifyContent: "center",
    alignItems: "center",
  },
  selectionBarText: {
    flex: 1,
    textAlign: "center",
    fontFamily: "Archivo-SemiBold",
    fontSize: 15,
  },

  emptyContainer: { paddingHorizontal: 24 },
  emptyCard: {
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 28,
    alignItems: "center",
  },
  emptyChip: {
    width: 64,
    height: 64,
    borderRadius: 20,
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 16,
  },
  emptyTitle: { fontFamily: "Archivo-Bold", fontSize: 19, marginBottom: 6 },
  emptySubtitle: {
    fontFamily: "Archivo-Regular",
    fontSize: 15,
    textAlign: "center",
    lineHeight: 21,
    marginBottom: 20,
  },
  emptyButton: { alignSelf: "stretch" },

  uploadOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "rgba(0,0,0,0.4)",
    justifyContent: "center",
    alignItems: "center",
    zIndex: 100,
  },
  uploadOverlayCard: {
    paddingHorizontal: 36,
    paddingVertical: 28,
    borderRadius: 22,
    alignItems: "center",
    gap: 14,
  },
  uploadOverlayText: { fontFamily: "Archivo-SemiBold", fontSize: 15 },

  viewer: { zIndex: 1000, elevation: 100 },
  viewerBackdrop: { backgroundColor: "#000000" },
  viewerList: { flex: 1 },
  viewerItemContainer: {
    width: SCREEN_WIDTH,
    height: "100%",
    justifyContent: "center",
    alignItems: "center",
  },
  viewerImage: { width: SCREEN_WIDTH, height: SCREEN_HEIGHT },
  viewerVideo: { width: SCREEN_WIDTH, height: SCREEN_HEIGHT * 0.7 },
  videoWrapper: {
    width: SCREEN_WIDTH,
    height: SCREEN_HEIGHT * 0.7,
    justifyContent: "center",
    alignItems: "center",
  },

  viewerTop: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 16,
  },
  viewerBottom: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 16,
    gap: 12,
  },
  viewerToolbar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  viewerGlassContent: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
  },
  viewerSolid: {
    backgroundColor: "rgba(44,44,46,0.92)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.12)",
  },
  viewerCircle: { width: 44, height: 44, borderRadius: 22 },
  viewerCirclePressable: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  viewerTitle: { flex: 1, height: 48, borderRadius: 24 },
  viewerTitleContent: {
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
  },
  viewerTitleMain: {
    fontFamily: "Archivo-SemiBold",
    fontSize: 15,
    color: "#FFFFFF",
  },
  viewerTitleSub: {
    fontFamily: "Archivo-Medium",
    fontSize: 12,
    color: "rgba(255,255,255,0.65)",
    marginTop: 1,
  },
  viewerInfo: { flex: 1, height: 44, borderRadius: 22 },
  viewerInfoContent: { paddingHorizontal: 16 },
  viewerInfoText: {
    fontFamily: "Archivo-Medium",
    fontSize: 13,
    color: "rgba(255,255,255,0.8)",
  },
  viewerCaption: {
    fontFamily: "Archivo-Medium",
    fontSize: 15,
    color: "#FFFFFF",
    lineHeight: 21,
    textAlign: "center",
    textShadowColor: "rgba(0,0,0,0.6)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
    paddingHorizontal: 8,
  },

  videoControls: { height: 48, borderRadius: 24 },
  videoControlsContent: { paddingHorizontal: 4, gap: 6 },
  videoControlButton: {
    width: 40,
    height: 40,
    justifyContent: "center",
    alignItems: "center",
  },
  videoTime: {
    fontFamily: "Archivo-Medium",
    fontSize: 12,
    color: "rgba(255,255,255,0.85)",
    fontVariant: ["tabular-nums"],
    minWidth: 36,
    textAlign: "center",
  },
  videoTrackHitbox: { flex: 1, height: 40, justifyContent: "center" },
  videoTrack: {
    height: 4,
    borderRadius: 2,
    backgroundColor: "rgba(255,255,255,0.25)",
    overflow: "hidden",
  },
  videoTrackFill: { height: "100%", backgroundColor: "#FFFFFF" },
  videoTrackThumb: {
    position: "absolute",
    width: 12,
    height: 12,
    borderRadius: 6,
    marginLeft: -6,
    backgroundColor: "#FFFFFF",
  },
});
