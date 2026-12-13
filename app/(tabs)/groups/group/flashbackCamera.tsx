/**
 * Cámara Flashback
 * Captura fotos durante una fiesta flashback, con los controles en cristal oscuro como la
 * Cámara de iOS y las últimas fotos del grupo, borrosas hasta el revelado.
 */
import { Ionicons } from "@expo/vector-icons";
import { CameraView, useCameraPermissions } from "expo-camera";
import * as Haptics from "expo-haptics";
import { Image } from "expo-image";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useFocusEffect } from "expo-router/react-navigation";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Linking, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Text } from "react-native-paper";
import Animated, {
  FadeIn,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { CTAButton } from "@/components/ui/CTAButton";
import { useSnackbar } from "@/components/ui/SnackbarContext";
import { StatusView } from "@/components/ui/StatusView";
import { getAvatarSeed, UserAvatar } from "@/components/ui/UserAvatar";
import { ViewerButton, ViewerGlass } from "@/components/ui/ViewerGlass";
import { useWidgetTone } from "@/components/widgets/visuals";
import { realtimeChannel } from "@/lib/realtime";
import { flashbackService } from "@/services/flashback.service";
import { t } from "@/lib/i18n";

function timeAgo(dateStr: string): string {
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return t("dates.now").toLowerCase();
  if (mins < 60) return t("dates.minutesAgo", { count: mins }).toLowerCase();
  const hours = Math.floor(mins / 60);
  if (hours < 24) return t("dates.hoursAgo", { count: hours }).toLowerCase();
  return t("dates.daysAgo", { count: Math.floor(hours / 24) }).toLowerCase();
}

export default function FlashbackCameraScreen() {
  const { id, partyId } = useLocalSearchParams<{
    id: string;
    partyId: string;
  }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const purple = useWidgetTone("purple");

  const { showSnackbar } = useSnackbar();

  const cameraRef = useRef<CameraView>(null);
  const mountedRef = useRef(true);
  const isTakingRef = useRef(false);
  const remainingRef = useRef(0);
  const cameraReadyRef = useRef(false);
  const [permission, requestPermission] = useCameraPermissions();
  const [flashEnabled, setFlashEnabled] = useState(false);
  const [facing, setFacing] = useState<"back" | "front">("back");
  const [isTaking, setIsTaking] = useState(false);
  const [remaining, setRemaining] = useState(0);
  const [photoLimit, setPhotoLimit] = useState(36);
  const [activityFeed, setActivityFeed] = useState<
    {
      user_id: string;
      user_name: string;
      avatar_url: string | null;
      taken_at: string;
      photo_url?: string;
    }[]
  >([]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const flashOpacity = useSharedValue(0);
  const flashStyle = useAnimatedStyle(() => ({
    opacity: flashOpacity.value,
  }));

  const counterScale = useSharedValue(1);
  const counterStyle = useAnimatedStyle(() => ({
    transform: [{ scale: counterScale.value }],
  }));

  const loadData = useCallback(async () => {
    if (!partyId || !id) return;
    if (isTakingRef.current) return;
    try {
      const [remainingShots, feed, partyData] = await Promise.all([
        flashbackService.getRemainingShots(partyId),
        flashbackService.getActivityFeed(partyId, id),
        flashbackService.getPartyById(partyId),
      ]);
      if (!mountedRef.current || isTakingRef.current) return;
      setRemaining(remainingShots);
      remainingRef.current = remainingShots;
      setActivityFeed(feed);

      if (partyData) {
        setPhotoLimit(partyData.photo_limit);
        if (partyData.status !== "active") {
          router.replace({
            pathname: "/groups/group/flashback",
            params: { id },
          } as any);
          return;
        }
      }

      if (remainingShots <= 0) {
        router.replace({
          pathname: "/groups/group/flashback",
          params: { id },
        } as any);
      }
    } catch {}
  }, [partyId, id, router]);

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [loadData]),
  );

  useEffect(() => {
    if (!partyId) return;

    const photosSubscription = realtimeChannel(`flashback-photos-${partyId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "flashback_photos",
          filter: `party_id=eq.${partyId}`,
        },
        () => {
          loadData();
        },
      )
      .subscribe();

    const partySubscription = realtimeChannel(
      `flashback-party-status-${partyId}`,
    )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "flashback_parties",
          filter: `id=eq.${partyId}`,
        },
        () => {
          loadData();
        },
      )
      .subscribe();

    return () => {
      photosSubscription.unsubscribe();
      partySubscription.unsubscribe();
    };
  }, [partyId, loadData]);

  const handleTakePhoto = async () => {
    if (
      isTakingRef.current ||
      !cameraRef.current ||
      !cameraReadyRef.current ||
      remainingRef.current <= 0
    )
      return;

    isTakingRef.current = true;
    setIsTaking(true);

    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
      flashOpacity.value = withSequence(
        withTiming(1, { duration: 50 }),
        withTiming(0, { duration: 200 }),
      );

      const camera = cameraRef.current;
      let photo;
      try {
        photo = await camera.takePictureAsync({ quality: 0.7 });
      } catch {
        if (mountedRef.current)
          showSnackbar(t("flashback.camera.captureError"), "error");
        return;
      }

      if (!photo?.uri) {
        if (mountedRef.current)
          showSnackbar(t("flashback.camera.captureFailed"), "error");
        return;
      }

      counterScale.value = withSequence(
        withTiming(1.3, { duration: 100 }),
        withTiming(1, { duration: 150 }),
      );

      try {
        await flashbackService.takePhoto(partyId!, photo.uri);
      } catch (uploadError: any) {
        if (!mountedRef.current) return;

        let msg = t("flashback.camera.uploadFailed");
        let shouldRedirect = false;

        if (uploadError?.message?.includes("Film is used up")) {
          msg = t("flashback.camera.rollFinished");
          shouldRedirect = true;
        } else if (uploadError?.message?.includes("Party is not active")) {
          msg = t("flashback.camera.partyOver");
          shouldRedirect = true;
        }

        showSnackbar(msg, "error");

        if (shouldRedirect) {
          setTimeout(() => {
            if (mountedRef.current) {
              router.replace({
                pathname: "/groups/group/flashback",
                params: { id },
              } as any);
            }
          }, 1500);
        }
        return;
      }

      if (!mountedRef.current) return;

      const newRemaining = remainingRef.current - 1;
      remainingRef.current = newRemaining;
      setRemaining(newRemaining);

      if (newRemaining <= 0) {
        router.replace({
          pathname: "/groups/group/flashback",
          params: { id },
        } as any);
      }
    } catch {
      if (mountedRef.current) showSnackbar(t("errors.unexpected"), "error");
    } finally {
      isTakingRef.current = false;
      if (mountedRef.current) setIsTaking(false);
      setTimeout(() => {
        if (mountedRef.current) loadData();
      }, 500);
    }
  };

  if (!permission?.granted) {
    return (
      <>
        <Stack.Screen options={{ headerShown: false }} />
        <StatusView
          icon="camera-outline"
          color={purple.accent}
          title={t("flashback.camera.access")}
          message={
            permission && !permission.canAskAgain
              ? t("flashback.camera.enableInSettings")
              : t("flashback.camera.needed")
          }
          onClose={() => router.back()}
        >
          {permission && !permission.canAskAgain ? (
            <CTAButton
              title={t("flashback.camera.openSettings")}
              iconName="settings-outline"
              onPress={() => Linking.openSettings()}
            />
          ) : (
            <CTAButton
              title={t("flashback.camera.allow")}
              iconName="camera"
              onPress={requestPermission}
            />
          )}
        </StatusView>
      </>
    );
  }

  const shotsTaken = photoLimit - remaining;

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={styles.container}>
        <CameraView
          ref={cameraRef}
          style={styles.camera}
          facing={facing}
          flash={flashEnabled ? "on" : "off"}
          onCameraReady={() => {
            cameraReadyRef.current = true;
          }}
        >
          <Animated.View
            style={[StyleSheet.absoluteFill, styles.flash, flashStyle]}
            pointerEvents="none"
          />
        </CameraView>

        {/* Arriba: volver, fotos del carrete y flash, en cristal oscuro como la Cámara */}
        <View style={[styles.topBar, { paddingTop: insets.top + 6 }]}>
          <ViewerButton
            icon="chevron-back"
            label={t("common.goBack")}
            onPress={() => router.back()}
          />

          <Animated.View style={counterStyle}>
            <ViewerGlass
              style={styles.counter}
              contentStyle={styles.counterContent}
            >
              <View
                accessible
                accessibilityLabel={t("flashback.camera.counter", {
                  taken: shotsTaken,
                  limit: photoLimit,
                  remaining,
                })}
                style={styles.counterContent}
              >
                <Text style={styles.counterValue}>
                  {shotsTaken}
                  <Text style={styles.counterTotal}> / {photoLimit}</Text>
                </Text>
              </View>
            </ViewerGlass>
          </Animated.View>

          <ViewerButton
            icon={flashEnabled ? "flash" : "flash-off"}
            label={
              flashEnabled
                ? t("flashback.camera.flashOff")
                : t("flashback.camera.flashOn")
            }
            color={flashEnabled ? "#FFD60A" : "#FFFFFF"}
            onPress={() => {
              setFlashEnabled((prev) => !prev);
              Haptics.selectionAsync();
            }}
          />
        </View>

        <View
          style={[
            styles.bottomSection,
            { paddingBottom: Math.max(insets.bottom, 12) + 12 },
          ]}
          pointerEvents="box-none"
        >
          {activityFeed.length > 0 && (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.feedContainer}
              style={styles.feedScroll}
              accessibilityLabel={t("flashback.camera.latest")}
            >
              {activityFeed.slice(0, 10).map((item, index) => (
                <Animated.View
                  key={`${item.taken_at}-${index}`}
                  entering={FadeIn.duration(300).delay(index * 50)}
                  style={styles.feedCard}
                  accessible
                  accessibilityLabel={`${item.user_name}, ${timeAgo(item.taken_at)}`}
                >
                  {item.photo_url ? (
                    <Image
                      source={{ uri: item.photo_url }}
                      style={StyleSheet.absoluteFill}
                      contentFit="cover"
                      blurRadius={8}
                      transition={200}
                    />
                  ) : (
                    <View style={styles.feedPlaceholder}>
                      <Ionicons
                        name="image"
                        size={20}
                        color="rgba(255,255,255,0.2)"
                      />
                    </View>
                  )}
                  <View style={styles.feedInfo}>
                    <UserAvatar
                      uri={item.avatar_url}
                      name={item.user_name}
                      seed={getAvatarSeed(item.user_id, id)}
                      size={22}
                      borderRadius={11}
                    />
                    <View style={styles.feedText}>
                      <Text style={styles.feedName} numberOfLines={1}>
                        {item.user_name}
                      </Text>
                      <Text style={styles.feedTime} numberOfLines={1}>
                        {timeAgo(item.taken_at)}
                      </Text>
                    </View>
                  </View>
                </Animated.View>
              ))}
            </ScrollView>
          )}

          <View style={styles.shutterRow}>
            <View style={styles.shutterSide} />

            <Pressable
              onPress={handleTakePhoto}
              disabled={isTaking || remaining <= 0}
              accessibilityRole="button"
              accessibilityLabel={t("flashback.camera.shoot")}
              accessibilityState={{ disabled: isTaking || remaining <= 0 }}
              style={({ pressed }) => [
                styles.shutterButton,
                {
                  opacity: isTaking || remaining <= 0 ? 0.4 : 1,
                  transform: [{ scale: pressed && !isTaking ? 0.92 : 1 }],
                },
              ]}
            >
              <View style={styles.shutterInner} />
            </Pressable>

            <View style={styles.shutterSide}>
              <ViewerButton
                icon="camera-reverse-outline"
                label={
                  facing === "back"
                    ? t("flashback.camera.front")
                    : t("flashback.camera.back")
                }
                onPress={() => {
                  setFacing((prev) => (prev === "back" ? "front" : "back"));
                  Haptics.selectionAsync();
                }}
              />
            </View>
          </View>
        </View>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#000000" },
  camera: { flex: 1 },
  flash: { backgroundColor: "#FFFFFF" },

  topBar: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
  },
  counter: { height: 44, borderRadius: 22 },
  counterContent: { paddingHorizontal: 18 },
  counterValue: {
    fontFamily: "Archivo-Bold",
    fontSize: 17,
    color: "#FFFFFF",
    fontVariant: ["tabular-nums"],
  },
  counterTotal: {
    fontFamily: "Archivo-Medium",
    color: "rgba(255,255,255,0.6)",
  },

  bottomSection: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    gap: 16,
  },

  feedScroll: { flexGrow: 0 },
  feedContainer: { paddingHorizontal: 16, gap: 8 },
  feedCard: {
    width: 136,
    height: 80,
    borderRadius: 16,
    overflow: "hidden",
    backgroundColor: "rgba(44,44,46,0.92)",
    justifyContent: "flex-end",
  },
  feedPlaceholder: {
    ...StyleSheet.absoluteFill,
    justifyContent: "center",
    alignItems: "center",
  },
  feedInfo: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 8,
    paddingVertical: 6,
    backgroundColor: "rgba(0,0,0,0.45)",
  },
  feedText: { flex: 1 },
  feedName: {
    fontFamily: "Archivo-SemiBold",
    fontSize: 12,
    color: "#FFFFFF",
  },
  feedTime: {
    fontFamily: "Archivo-Regular",
    fontSize: 11,
    color: "rgba(255,255,255,0.7)",
  },

  shutterRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 32,
  },
  shutterSide: {
    width: 44,
    alignItems: "center",
  },
  // Disparador como el de la Cámara de iOS: aro blanco y círculo blanco dentro
  shutterButton: {
    width: 78,
    height: 78,
    borderRadius: 39,
    borderWidth: 4,
    borderColor: "#FFFFFF",
    justifyContent: "center",
    alignItems: "center",
  },
  shutterInner: {
    width: 62,
    height: 62,
    borderRadius: 31,
    backgroundColor: "#FFFFFF",
  },
});
