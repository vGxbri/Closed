/**
 * Usuarios bloqueados
 * Lista de las personas bloqueadas, con la opción de desbloquearlas.
 */
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { Text, useTheme } from "react-native-paper";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { FloatingTopBar, TOP_BAR_HEIGHT } from "@/components/ui/FloatingTopBar";
import { useSnackbar } from "@/components/ui/SnackbarContext";
import { StepTitle } from "@/components/ui/StepTitle";
import { getAvatarSeed, UserAvatar } from "@/components/ui/UserAvatar";
import { useBlockedUsers } from "@/hooks/useBlockedUsers";
import {
  BlockedProfile,
  moderationService,
} from "@/services/moderation.service";
import { t } from "@/lib/i18n";

export default function BlockedUsersScreen() {
  const router = useRouter();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { showSnackbar } = useSnackbar();
  const { blockedIds, unblock } = useBlockedUsers();

  const [profiles, setProfiles] = useState<BlockedProfile[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    moderationService
      .getBlockedProfiles([...blockedIds])
      .then((data) => {
        if (mounted) setProfiles(data);
      })
      .catch(() => {
        if (mounted) showSnackbar(t("blocked.loadFailed"), "error");
      })
      .finally(() => {
        if (mounted) setIsLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [blockedIds, showSnackbar]);

  const handleUnblock = async (profile: BlockedProfile) => {
    setBusyId(profile.id);
    try {
      await unblock(profile.id);
      showSnackbar(
        t("blocked.unblocked", { name: profile.display_name }),
        "success",
      );
    } catch {
      showSnackbar(t("blocked.unblockFailed"), "error");
    } finally {
      setBusyId(null);
    }
  };

  const neutralFill = theme.dark
    ? "rgba(255,255,255,0.08)"
    : "rgba(0,0,0,0.05)";

  const visibleProfiles = profiles.filter((p) => blockedIds.has(p.id));

  return (
    <View
      style={[styles.container, { backgroundColor: theme.colors.background }]}
    >
      <ScrollView
        contentContainerStyle={[
          styles.content,
          {
            paddingTop: insets.top + TOP_BAR_HEIGHT,
            paddingBottom: insets.bottom + 32,
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <StepTitle
          main={t("blocked.titleMain")}
          accent={t("blocked.titleAccent")}
          subtitle={t("blocked.subtitle")}
        />

        {isLoading && blockedIds.size > 0 ? (
          <ActivityIndicator style={styles.loader} />
        ) : visibleProfiles.length === 0 ? (
          <View style={[styles.empty, { backgroundColor: neutralFill }]}>
            <Ionicons
              name="ban-outline"
              size={28}
              color={theme.colors.onSurfaceVariant}
            />
            <Text
              style={[
                styles.emptyText,
                { color: theme.colors.onSurfaceVariant },
              ]}
            >
              {t("blocked.empty")}
            </Text>
          </View>
        ) : (
          <View style={[styles.group, { backgroundColor: neutralFill }]}>
            {visibleProfiles.map((profile, index) => (
              <View key={profile.id} style={styles.row}>
                <UserAvatar
                  uri={profile.avatar_url}
                  name={profile.display_name}
                  seed={getAvatarSeed(profile.id)}
                  size={40}
                  borderRadius={20}
                />
                {/* El separador nace tras el avatar, como en las listas de iOS */}
                <View
                  style={[
                    styles.rowContent,
                    index < visibleProfiles.length - 1 && {
                      borderBottomWidth: StyleSheet.hairlineWidth,
                      borderBottomColor: theme.colors.outlineVariant,
                    },
                  ]}
                >
                  <Text
                    style={[styles.name, { color: theme.colors.onSurface }]}
                    numberOfLines={1}
                  >
                    {profile.display_name}
                  </Text>
                  <Pressable
                    onPress={() => handleUnblock(profile)}
                    disabled={busyId === profile.id}
                    accessibilityRole="button"
                    accessibilityLabel={t("blocked.unblockName", {
                      name: profile.display_name,
                    })}
                    hitSlop={6}
                    style={({ pressed }) => [
                      styles.unblockButton,
                      {
                        backgroundColor: `${theme.colors.primary}1F`,
                        opacity: pressed || busyId === profile.id ? 0.6 : 1,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.unblockText,
                        { color: theme.colors.primary },
                      ]}
                    >
                      {t("blocked.unblock")}
                    </Text>
                  </Pressable>
                </View>
              </View>
            ))}
          </View>
        )}
      </ScrollView>

      <FloatingTopBar onBack={() => router.back()} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    paddingHorizontal: 20,
  },
  loader: {
    marginTop: 32,
  },
  empty: {
    marginTop: 24,
    borderRadius: 22,
    padding: 24,
    alignItems: "center",
    gap: 12,
  },
  emptyText: {
    fontFamily: "Archivo-Medium",
    fontSize: 14,
    lineHeight: 20,
    textAlign: "center",
  },
  group: {
    marginTop: 24,
    borderRadius: 22,
    overflow: "hidden",
    paddingLeft: 14,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
  },
  rowContent: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    minHeight: 64,
    paddingRight: 14,
  },
  name: {
    flexShrink: 1,
    fontFamily: "Archivo-SemiBold",
    fontSize: 16,
  },
  unblockButton: {
    minHeight: 36,
    paddingHorizontal: 14,
    borderRadius: 18,
    justifyContent: "center",
  },
  unblockText: {
    fontFamily: "Archivo-SemiBold",
    fontSize: 14,
  },
});
