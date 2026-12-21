/**
 * Flashback revelado
 * Resumen de la fiesta y sus fotos en cuadrícula, como el archivo del grupo, con el mismo visor:
 * la foto crece desde su miniatura, se cierra arrastrando y vuelve a su hueco.
 * Desde el menú se cambia de flashback, se crea otro o se elimina.
 */
import { BlurTargetView } from "expo-blur";
import { File, Paths } from "expo-file-system";
import * as Haptics from "expo-haptics";
import { Image } from "expo-image";
import {
  Stack,
  useLocalSearchParams,
  useNavigation,
  useRouter,
} from "expo-router";
import { useFocusEffect } from "expo-router/react-navigation";
import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  Dimensions,
  FlatList,
  type HostInstance,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { Text, useTheme } from "react-native-paper";
import Animated, {
  FadeIn,
  FadeInDown,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import RNShare from "react-native-share";

import { CreatePartySheet } from "@/components/flashback/CreatePartySheet";
import {
  FlashbackEmpty,
  FlashbackPartyRow,
  FlashbackRowSeparator,
  FlashbackSummary,
  formatPartyDate,
} from "@/components/flashback/FlashbackRows";
import { BottomSheetModal } from "@/components/ui/BottomSheetModal";
import { CircleButton } from "@/components/ui/CircleButton";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { FloatingTopBar, TOP_BAR_HEIGHT } from "@/components/ui/FloatingTopBar";
import { MenuOption, OptionsMenu } from "@/components/ui/OptionsMenu";
import { useSnackbar } from "@/components/ui/SnackbarContext";
import { StepTitle } from "@/components/ui/StepTitle";
import {
  VIEWER_BUTTON_SIZE,
  ViewerButton,
  ViewerGlass,
} from "@/components/ui/ViewerGlass";
import { ZoomableImage } from "@/components/ui/ZoomableImage";
import { ZoomFrame } from "@/components/ui/ZoomFrame";
import { useAuth, useGroup } from "@/hooks";
import {
  flashbackService,
  getFlashbackThumbUrl,
} from "@/services/flashback.service";
import {
  FlashbackPartyWithDetails,
  FlashbackPhotoWithUser,
} from "@/types/database";
import { formatDate, formatTime } from "@/lib/format";
import { t } from "@/lib/i18n";

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get("window");

// Cuadrícula como la del archivo: tres columnas cuadradas con una separación mínima
const GRID_COLUMNS = 3;
const GRID_GAP = 2;

// Muelles de la transición, los mismos que el visor del archivo
const ZOOM_SPRING = { duration: 420, dampingRatio: 0.86 };
const BACK_SPRING = { duration: 350, dampingRatio: 0.9 };

interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

// Proporción de cada foto, conocida al cargar su miniatura en la cuadrícula
const knownAspects = new Map<string, number>();

// Marco de la foto en el visor: ajustada a toda la pantalla
const getViewerRect = (photo: FlashbackPhotoWithUser): Rect => {
  const aspect = knownAspects.get(photo.id) ?? 3 / 4;
  const width = Math.min(SCREEN_WIDTH, SCREEN_HEIGHT * aspect);
  const height = width / aspect;
  return {
    x: (SCREEN_WIDTH - width) / 2,
    y: (SCREEN_HEIGHT - height) / 2,
    width,
    height,
  };
};

const authorOf = (photo: FlashbackPhotoWithUser) =>
  photo.user?.display_name ?? t("flashback.party.anonymous");

// Fotos sin miniatura (las anteriores a que se generaran): se pinta la foto entera
const missingThumbs = new Set<string>();

const gridSource = (photo: FlashbackPhotoWithUser) =>
  missingThumbs.has(photo.id)
    ? photo.photo_url
    : getFlashbackThumbUrl(photo.photo_url);

interface PhotoCellProps {
  photo: FlashbackPhotoWithUser;
  size: number;
  /** Abierta en el visor: la foto "sale" de su hueco mientras se ve. */
  isHidden: boolean;
  onPress: (photo: FlashbackPhotoWithUser) => void;
  registerCell: (id: string, node: HostInstance | null) => void;
}

const PhotoCell = React.memo<PhotoCellProps>(
  ({ photo, size, isHidden, onPress, registerCell }) => {
    const theme = useTheme();
    const photoId = photo.id;
    const [uri, setUri] = useState(() => gridSource(photo));

    const setRef = useCallback(
      (node: HostInstance | null) => registerCell(photoId, node),
      [registerCell, photoId],
    );

    const handleLoad = useCallback(
      (event: { source: { width: number; height: number } }) => {
        const { width, height } = event.source;
        if (width > 0 && height > 0) knownAspects.set(photoId, width / height);
      },
      [photoId],
    );

    // Sin miniatura en el almacenamiento: se queda con la foto entera
    const handleError = useCallback(() => {
      if (uri === photo.photo_url) return;
      missingThumbs.add(photoId);
      setUri(photo.photo_url);
    }, [uri, photo.photo_url, photoId]);

    return (
      <Pressable
        ref={setRef}
        onPress={() => onPress(photo)}
        accessibilityRole="imagebutton"
        accessibilityLabel={t("flashback.party.photoBy", {
          name: authorOf(photo),
        })}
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
        <Image
          source={{ uri }}
          onLoad={handleLoad}
          onError={handleError}
          recyclingKey={photo.id}
          cachePolicy="memory-disk"
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          transition={150}
        />
      </Pressable>
    );
  },
);

PhotoCell.displayName = "PhotoCell";

interface ViewerPageProps {
  photo: FlashbackPhotoWithUser;
  onToggleUI: () => void;
  onLoad: (photoId: string) => void;
  onZoomChange: (zoomed: boolean) => void;
}

// Página del visor: la miniatura, ya en memoria por la cuadrícula, se ve al instante
// mientras llega la foto entera. Se acerca pellizcando o con doble toque
const ViewerPage = React.memo<ViewerPageProps>(
  ({ photo, onToggleUI, onLoad, onZoomChange }) => {
    const fit = getViewerRect(photo);
    return (
      <ZoomableImage
        width={SCREEN_WIDTH}
        height={SCREEN_HEIGHT}
        contentWidth={fit.width}
        contentHeight={fit.height}
        onZoomChange={onZoomChange}
        onTap={onToggleUI}
        accessibilityLabel={t("flashback.party.photoBy", {
          name: authorOf(photo),
        })}
      >
        <Image
          source={{ uri: photo.photo_url }}
          placeholder={{ uri: gridSource(photo) }}
          placeholderContentFit="contain"
          recyclingKey={photo.id}
          cachePolicy="memory-disk"
          onLoad={() => onLoad(photo.id)}
          style={styles.viewerImage}
          contentFit="contain"
        />
      </ZoomableImage>
    );
  },
);

ViewerPage.displayName = "ViewerPage";

interface ViewerProps {
  photos: FlashbackPhotoWithUser[];
  initialIndex: number;
  /** Celda desde la que se abre, para crecer desde ella; null si no se pudo medir. */
  originRect: Rect | null;
  /** Dónde está ahora la celda de una foto, para volver a ella al cerrar. */
  getCellRect: (id: string) => Promise<Rect | null>;
  /** La foto que se está viendo: su celda se oculta mientras tanto. */
  onCurrentChange: (id: string) => void;
  onClose: () => void;
  onShare: (photo: FlashbackPhotoWithUser) => void;
}

type ViewerPhase = "opening" | "open" | "closing";

// Visor como el del archivo: la foto crece desde su miniatura, se pasa de una a otra
// deslizando, se cierra arrastrando y vuelve a su hueco de la cuadrícula.
// La imagen que viaja entre la celda y el visor está siempre montada con la foto actual,
// así que al cerrar ya está pintada y no parpadea. Se monta al abrir el visor.
function FlashbackPhotoViewer({
  photos,
  initialIndex,
  originRect,
  getCellRect,
  onCurrentChange,
  onClose,
  onShare,
}: ViewerProps) {
  const insets = useSafeAreaInsets();
  const [startRect] = useState(() => {
    const photo = photos[initialIndex];
    return originRect && photo
      ? { from: originRect, to: getViewerRect(photo) }
      : null;
  });
  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const [showUI, setShowUI] = useState(true);
  const [isDragging, setIsDragging] = useState(false);
  // Con la foto acercada, deslizar mueve la foto: ni cambia de foto ni cierra
  const [zoomed, setZoomed] = useState(false);
  // opening: la miniatura crece desde su celda; open: el carrusel; closing: vuelve a su celda
  const [phase, setPhase] = useState<ViewerPhase>(
    startRect ? "opening" : "open",
  );
  // El carrusel se monta al terminar de crecer la miniatura: montarlo a la vez que empieza
  // la animación le roba los primeros fotogramas y se nota un tirón al abrir
  const [listMounted, setListMounted] = useState(!startRect);

  // El carrusel se enseña cuando la miniatura ha llegado y la foto de su página está pintada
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
  // Marco de la imagen viajera; mientras el visor está abierto, el de la foto actual
  const initialRect = startRect?.from ?? getViewerRect(photos[initialIndex]);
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
    // Si la foto tarda, se enseña el carrusel igualmente con su miniatura
    setTimeout(() => {
      pageLoadedRef.current = true;
      reveal();
    }, 350);
  }, [reveal]);

  const handlePageLoad = useCallback(
    (photoId: string) => {
      if (photoId !== photos[initialIndex]?.id) return;
      pageLoadedRef.current = true;
      reveal();
    },
    [photos, initialIndex, reveal],
  );

  const toggleUI = useCallback(() => setShowUI((prev) => !prev), []);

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

    const photo = photos[currentIndex] ?? photos[0];
    if (!photo) {
      onClose();
      return;
    }

    const base = getViewerRect(photo);
    const s = scale.get();
    const centerX = base.x + base.width / 2 + translateX.get();
    const centerY = base.y + base.height / 2 + translateY.get();

    // La imagen viajera ya muestra esta foto: se coloca donde está la página y se cambian
    zoomX.set(centerX - (base.width * s) / 2);
    zoomY.set(centerY - (base.height * s) / 2);
    zoomW.set(base.width * s);
    zoomH.set(base.height * s);
    zoomOpacity.set(1);
    listOpacity.set(0);
    setPhase("closing");

    const to = await getCellRect(photo.id);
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
    photos,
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

  const handleScrollEnd = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const index = Math.round(event.nativeEvent.contentOffset.x / SCREEN_WIDTH);
    const photo = photos[index];
    if (!photo || index === currentIndex) return;
    setCurrentIndex(index);
    onCurrentChange(photo.id);
    // La imagen viajera pasa a la nueva foto, oculta, para tenerla lista al cerrar
    const rect = getViewerRect(photo);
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
        Math.max(0, 1 - Math.abs(event.translationY) / (SCREEN_HEIGHT * 0.35)),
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
  const backdropStyle = useAnimatedStyle(() => ({ opacity: backdrop.get() }));
  const fade = useAnimatedStyle(() => ({ opacity: ui.get() }));

  const renderPage = useCallback(
    ({ item }: { item: FlashbackPhotoWithUser }) => (
      <ViewerPage
        photo={item}
        onToggleUI={toggleUI}
        onLoad={handlePageLoad}
        onZoomChange={setZoomed}
      />
    ),
    [toggleUI, handlePageLoad],
  );

  const photo = photos[currentIndex] ?? photos[0];
  if (!photo) return null;

  const author = authorOf(photo);
  const base = getViewerRect(photo);
  const date = new Date(photo.created_at);
  const dateText = formatDate(date, {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  const timeText = formatTime(date);

  return (
    <View style={[StyleSheet.absoluteFill, styles.viewer]}>
      <Animated.View
        style={[StyleSheet.absoluteFill, styles.viewerBackdrop, backdropStyle]}
      />

      {listMounted && (
        <GestureDetector gesture={panGesture}>
          <Animated.View style={[styles.viewerList, listStyle]}>
            <FlatList
              data={photos}
              horizontal
              pagingEnabled
              scrollEnabled={phase === "open" && !zoomed}
              showsHorizontalScrollIndicator={false}
              keyExtractor={(item) => item.id}
              onMomentumScrollEnd={handleScrollEnd}
              getItemLayout={(_, index) => ({
                length: SCREEN_WIDTH,
                offset: SCREEN_WIDTH * index,
                index,
              })}
              initialScrollIndex={initialIndex}
              // Solo la foto actual y sus vecinas
              initialNumToRender={1}
              maxToRenderPerBatch={2}
              windowSize={3}
              renderItem={renderPage}
            />
          </Animated.View>
        </GestureDetector>
      )}

      {/* Imagen viajera: recortada como la celda al salir y entera al llegar */}
      <ZoomFrame
        x={zoomX}
        y={zoomY}
        width={zoomW}
        height={zoomH}
        opacity={zoomOpacity}
        baseWidth={base.width}
        baseHeight={base.height}
      >
        <Image
          source={{ uri: photo.photo_url }}
          placeholder={{ uri: gridSource(photo) }}
          placeholderContentFit="cover"
          recyclingKey={photo.id}
          cachePolicy="memory-disk"
          style={StyleSheet.absoluteFill}
          contentFit="cover"
        />
      </ZoomFrame>

      {/* Arriba: volver, y quién y cuándo la hizo */}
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
            accessibilityLabel={t("flashback.party.photoByAt", {
              name: author,
              date: dateText,
              time: timeText,
            })}
            style={styles.viewerTitleContent}
          >
            <Text numberOfLines={1} style={styles.viewerTitleMain}>
              {author}
            </Text>
            <Text numberOfLines={1} style={styles.viewerTitleSub}>
              {dateText} · {timeText}
            </Text>
          </View>
        </ViewerGlass>
        <View style={styles.viewerSpacer} />
      </View>

      {/* Abajo: compartir y en qué foto del carrete estamos */}
      <View
        style={[
          styles.viewerBottom,
          { paddingBottom: Math.max(insets.bottom, 12) + 4 },
        ]}
        pointerEvents={chromeVisible ? "box-none" : "none"}
      >
        <ViewerButton
          icon="share-outline"
          label={t("common.share")}
          onPress={() => onShare(photo)}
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
            {t("flashback.party.photoPosition", {
              number: photo.shot_number,
              position: currentIndex + 1,
              total: photos.length,
            })}
          </Text>
        </ViewerGlass>
        <View style={styles.viewerSpacer} />
      </View>
    </View>
  );
}

const GridSeparator = () => <View style={styles.gridSeparator} />;

export default function FlashbackPartyScreen() {
  const { id, partyId } = useLocalSearchParams<{
    id: string;
    partyId?: string;
  }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const { showSnackbar } = useSnackbar();
  const { user } = useAuth();
  const { group, isAdmin } = useGroup(id);
  const backgroundRef = React.useRef(null);

  const canCreateParty =
    isAdmin || (group?.settings?.allow_member_create_flashback_party ?? true);

  const [party, setParty] = useState<FlashbackPartyWithDetails | null>(null);
  const [photos, setPhotos] = useState<FlashbackPhotoWithUser[]>([]);
  const [activeParty, setActiveParty] =
    useState<FlashbackPartyWithDetails | null>(null);
  const [archivedParties, setArchivedParties] = useState<
    FlashbackPartyWithDetails[]
  >([]);
  const [isLoading, setIsLoading] = useState(true);
  const [menuVisible, setMenuVisible] = useState(false);
  const [showCreateSheet, setShowCreateSheet] = useState(false);
  const [showSwitchSheet, setShowSwitchSheet] = useState(false);
  const [viewer, setViewer] = useState<{
    index: number;
    origin: Rect | null;
  } | null>(null);
  // La foto abierta en el visor deja su hueco vacío en la cuadrícula
  const [hiddenId, setHiddenId] = useState<string | null>(null);
  const cellRefs = useRef(new Map<string, HostInstance>());
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const navigation = useNavigation();

  // Con el visor abierto, deslizar hacia la derecha pasa a la foto anterior: el gesto
  // de volver atrás de iOS, que en iOS 26 vale desde cualquier punto, lo tomaba por salir
  useEffect(() => {
    navigation.setOptions({ gestureEnabled: !viewer });
  }, [navigation, viewer]);

  const cellSize = (width - GRID_GAP * (GRID_COLUMNS - 1)) / GRID_COLUMNS;

  const loadPartyData = useCallback(async (pId: string) => {
    try {
      const [partyData, photosData] = await Promise.all([
        flashbackService.getPartyById(pId),
        flashbackService.getPartyPhotos(pId),
      ]);
      setParty(partyData);
      setPhotos(photosData);
    } catch {}
  }, []);

  // Solo la primera carga cuenta como carga: al volver se refresca por detrás
  const loadData = useCallback(async () => {
    if (!id) return;
    try {
      const [archived, active] = await Promise.all([
        flashbackService.getPartyArchive(id),
        flashbackService.getActiveParty(id),
      ]);
      setArchivedParties(archived);
      setActiveParty(active);
      const target =
        partyId || (archived.length > 0 ? archived[0].id : null) || active?.id;
      if (target) await loadPartyData(target);
    } catch {
    } finally {
      setIsLoading(false);
    }
  }, [id, partyId, loadPartyData]);

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [loadData]),
  );

  // Todas las fiestas, sin repetir: la que se ve, la que está en marcha y las reveladas
  const allParties = (() => {
    const seen = new Set<string>();
    const list: FlashbackPartyWithDetails[] = [];
    const add = (p: FlashbackPartyWithDetails | null | undefined) => {
      if (p && !seen.has(p.id)) {
        seen.add(p.id);
        list.push(p);
      }
    };
    add(party);
    add(activeParty);
    for (const ap of archivedParties) add(ap);
    return list;
  })();

  const handleSwitchParty = async (selected: FlashbackPartyWithDetails) => {
    setShowSwitchSheet(false);
    if (selected.id === party?.id) return;

    if (selected.status === "active") {
      router.replace({
        pathname: "/groups/group/flashbackCamera",
        params: { id, partyId: selected.id },
      } as any);
      return;
    }
    if (selected.status === "scheduled" || selected.status === "film_used") {
      router.replace({
        pathname: "/groups/group/flashback",
        params: { id },
      } as any);
      return;
    }

    setIsLoading(true);
    setPhotos([]);
    await loadPartyData(selected.id);
    setIsLoading(false);
  };

  const handleDeleteParty = async () => {
    if (!party || isDeleting) return;
    try {
      setIsDeleting(true);
      await flashbackService.deleteParty(party.id);
      showSnackbar(t("flashback.party.deleted"), "success");
      router.back();
    } catch {
      showSnackbar(t("flashback.party.deleteFailed"), "error");
    } finally {
      setIsDeleting(false);
      setShowDeleteConfirm(false);
    }
  };

  const registerCell = useCallback(
    (photoId: string, node: HostInstance | null) => {
      if (node) cellRefs.current.set(photoId, node);
      else cellRefs.current.delete(photoId);
    },
    [],
  );

  // Posición en pantalla de una celda; null si no está montada o no se ve
  const getCellRect = useCallback(
    (photoId: string) =>
      new Promise<Rect | null>((resolve) => {
        const node = cellRefs.current.get(photoId);
        if (!node) {
          resolve(null);
          return;
        }
        node.measureInWindow((x, y, w, h) => {
          const onScreen = w > 0 && y + h > 0 && y < SCREEN_HEIGHT;
          resolve(onScreen ? { x, y, width: w, height: h } : null);
        });
      }),
    [],
  );

  const openViewer = useCallback(
    async (photo: FlashbackPhotoWithUser) => {
      const index = photos.findIndex((p) => p.id === photo.id);
      const origin = await getCellRect(photo.id);
      setHiddenId(photo.id);
      setViewer({ index: index >= 0 ? index : 0, origin });
    },
    [photos, getCellRect],
  );

  const closeViewer = useCallback(() => {
    setViewer(null);
    setHiddenId(null);
  }, []);

  // Descarga la foto a la caché y abre la hoja de compartir del sistema
  const handleShare = useCallback(
    async (photo: FlashbackPhotoWithUser) => {
      try {
        showSnackbar(t("flashback.party.preparingShare"), "info");
        const ext = photo.photo_url.split(".").pop()?.split("?")[0] || "jpg";
        const localFile = new File(Paths.cache, `flashback_${photo.id}.${ext}`);
        if (!localFile.exists) {
          await File.downloadFileAsync(photo.photo_url, localFile);
        }
        await RNShare.open({
          urls: [localFile.uri],
          type: "image/*",
          failOnCancel: false,
        });
      } catch {
        showSnackbar(t("flashback.party.shareFailed"), "error");
      }
    },
    [showSnackbar],
  );

  const canDelete = !!party && (isAdmin || party.created_by === user?.id);
  const menuOptions: MenuOption[] = [
    ...(allParties.length > 1
      ? [
          {
            label: t("flashback.party.others"),
            icon: "albums-outline" as const,
            action: () => setShowSwitchSheet(true),
          },
        ]
      : []),
    ...(canCreateParty
      ? [
          {
            label: t("flashback.new"),
            icon: "add-circle-outline" as const,
            action: () => setShowCreateSheet(true),
          },
        ]
      : []),
    ...(canDelete
      ? [
          {
            label: t("flashback.party.delete"),
            icon: "trash-outline" as const,
            action: () => setShowDeleteConfirm(true),
            isDestructive: true,
          },
        ]
      : []),
  ];

  const photographers = new Set(photos.map((p) => p.taken_by)).size;

  const renderCell = useCallback(
    ({ item }: { item: FlashbackPhotoWithUser }) => (
      <PhotoCell
        photo={item}
        size={cellSize}
        isHidden={item.id === hiddenId}
        onPress={openViewer}
        registerCell={registerCell}
      />
    ),
    [cellSize, hiddenId, openViewer, registerCell],
  );

  const listHeader = (
    <View style={{ paddingTop: insets.top + TOP_BAR_HEIGHT }}>
      <StepTitle main="Flashback" accent={t("flashback.party.titleAccent")} />
      {party && (
        <Animated.View
          entering={FadeInDown.duration(400)}
          style={[styles.padded, styles.summary]}
        >
          <FlashbackSummary
            icon="film-outline"
            label={t("flashback.party.revealedOn", {
              date: formatPartyDate(party.reveals_at),
            })}
            value={party.name}
            detail={`${t("flashback.photoCount", { count: photos.length })} · ${t(
              "flashback.party.photographers",
              { count: photographers },
            )}`}
            emphasized
            isName
          />
        </Animated.View>
      )}
    </View>
  );

  const listEmpty = isLoading ? (
    <Animated.View entering={FadeIn.duration(300)} style={styles.skeletonGrid}>
      {Array.from({ length: GRID_COLUMNS * 4 }).map((_, i) => (
        <View
          key={i}
          style={{
            width: cellSize,
            height: cellSize,
            backgroundColor: theme.dark
              ? "rgba(255,255,255,0.08)"
              : "rgba(0,0,0,0.05)",
          }}
        />
      ))}
    </Animated.View>
  ) : (
    <View style={styles.padded}>
      <FlashbackEmpty
        icon="images-outline"
        title={t("flashback.party.noPhotos.title")}
        message={t("flashback.party.noPhotos.message")}
      />
    </View>
  );

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <BlurTargetView
        ref={backgroundRef}
        style={[styles.container, { backgroundColor: theme.colors.background }]}
      >
        <FlatList
          data={isLoading && photos.length === 0 ? [] : photos}
          keyExtractor={(item) => item.id}
          renderItem={renderCell}
          numColumns={GRID_COLUMNS}
          columnWrapperStyle={styles.gridRow}
          ItemSeparatorComponent={GridSeparator}
          ListHeaderComponent={listHeader}
          ListHeaderComponentStyle={styles.listHeader}
          ListEmptyComponent={listEmpty}
          extraData={renderCell}
          contentContainerStyle={{ paddingBottom: insets.bottom + 32 }}
          showsVerticalScrollIndicator={false}
          initialNumToRender={GRID_COLUMNS * 6}
          windowSize={7}
        />

        <FloatingTopBar
          onBack={() => router.back()}
          right={
            menuOptions.length > 0 ? (
              <CircleButton
                icon="ellipsis-horizontal"
                label={t("flashback.party.options")}
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  setMenuVisible(true);
                }}
              />
            ) : undefined
          }
        />

        {viewer && (
          <FlashbackPhotoViewer
            photos={photos}
            initialIndex={viewer.index}
            originRect={viewer.origin}
            getCellRect={getCellRect}
            onCurrentChange={setHiddenId}
            onClose={closeViewer}
            onShare={handleShare}
          />
        )}
      </BlurTargetView>

      <OptionsMenu
        visible={menuVisible}
        title={party?.name ?? "Flashback"}
        options={menuOptions}
        onDismiss={() => setMenuVisible(false)}
        blurTarget={backgroundRef}
      />

      <BottomSheetModal
        visible={showSwitchSheet}
        onDismiss={() => setShowSwitchSheet(false)}
        blurTarget={backgroundRef}
        contentStyle={styles.sheetContent}
      >
        <Text
          accessibilityRole="header"
          style={[styles.sheetTitle, { color: theme.colors.onSurface }]}
        >
          Flashbacks
        </Text>
        <ScrollView
          style={[
            styles.sheetGroup,
            {
              backgroundColor: theme.dark
                ? "rgba(255,255,255,0.08)"
                : "rgba(0,0,0,0.05)",
            },
          ]}
          showsVerticalScrollIndicator={false}
        >
          {allParties.map((item, index) => (
            <React.Fragment key={item.id}>
              {index > 0 && <FlashbackRowSeparator />}
              <FlashbackPartyRow
                party={item}
                onPress={handleSwitchParty}
                selected={item.id === party?.id}
              />
            </React.Fragment>
          ))}
        </ScrollView>
      </BottomSheetModal>

      <CreatePartySheet
        visible={showCreateSheet}
        onDismiss={() => setShowCreateSheet(false)}
        groupId={id!}
        onCreated={() => {
          router.replace({
            pathname: "/groups/group/flashback",
            params: { id },
          } as any);
        }}
        blurTarget={backgroundRef}
      />

      <ConfirmDialog
        visible={showDeleteConfirm}
        title={t("flashback.party.delete")}
        message={t("flashback.party.deleteConfirm", {
          name: party?.name ?? "",
        })}
        type="error"
        confirmText={isDeleting ? "Eliminando..." : t("common.delete")}
        cancelText={t("common.cancel")}
        onConfirm={handleDeleteParty}
        onCancel={() => setShowDeleteConfirm(false)}
        blurTargetRef={backgroundRef}
      />
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  padded: { paddingHorizontal: 24 },
  summary: { marginTop: 12 },
  listHeader: { marginBottom: 24 },
  gridRow: { gap: GRID_GAP },
  gridSeparator: { height: GRID_GAP },
  skeletonGrid: { flexDirection: "row", flexWrap: "wrap", gap: GRID_GAP },
  cellPressed: { opacity: 0.8 },
  cellHidden: { opacity: 0 },

  sheetContent: {
    paddingHorizontal: 16,
    paddingBottom: 34,
  },
  sheetTitle: {
    fontFamily: "Archivo-Bold",
    fontSize: 20,
    lineHeight: 25,
    paddingHorizontal: 6,
    paddingTop: 4,
    marginBottom: 14,
  },
  sheetGroup: {
    borderRadius: 22,
    maxHeight: 420,
  },

  viewer: { zIndex: 1000, elevation: 100 },
  viewerBackdrop: { backgroundColor: "#000000" },
  viewerList: { flex: 1 },
  viewerImage: { width: SCREEN_WIDTH, height: SCREEN_HEIGHT },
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
  viewerSpacer: { width: VIEWER_BUTTON_SIZE },
  viewerBottom: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  viewerInfo: { flex: 1, height: 44, borderRadius: 22 },
  viewerInfoContent: { paddingHorizontal: 18 },
  viewerInfoText: {
    fontFamily: "Archivo-Medium",
    fontSize: 13,
    color: "rgba(255,255,255,0.8)",
    fontVariant: ["tabular-nums"],
  },
});
