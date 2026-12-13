/**
 * Miembros del grupo
 * Lista de integrantes con avatares, roles y acciones de administración.
 */
import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams } from "expo-router";
import { BlurTargetView } from "expo-blur";
import React, { useRef } from "react";
import { ScrollView, StyleSheet, TouchableOpacity, View } from "react-native";
import { ActivityIndicator, Surface, Text, useTheme } from "react-native-paper";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  getMemberAvatarUrl,
  getMemberDisplayName,
  roleLabel,
} from "@/lib/memberProfile";
import { getAvatarSeed, UserAvatar } from "@/components/ui/UserAvatar";
import { ConfirmDialog, DialogType } from "@/components/ui/ConfirmDialog";
import { CustomHeader } from "@/components/ui/CustomHeader";
import { MenuOption, OptionsMenu } from "@/components/ui/OptionsMenu";
import { useSnackbar } from "@/components/ui/SnackbarContext";
import { useAuth, useGroup } from "@/hooks";
import { t } from "@/lib/i18n";

export default function GroupMembersScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const theme = useTheme();
  const { showSnackbar } = useSnackbar();
  const { user } = useAuth();

  const [dialogConfig, setDialogConfig] = React.useState<{
    visible: boolean;
    title: string;
    message: string;
    type: DialogType;
    confirmText?: string;
    onConfirm: () => void;
  }>({
    visible: false,
    title: "",
    message: "",
    type: "info",
    onConfirm: () => {},
  });

  const [optionsMenu, setOptionsMenu] = React.useState<{
    visible: boolean;
    title: string;
    options: MenuOption[];
  }>({
    visible: false,
    title: "",
    options: [],
  });

  const hideDialog = () =>
    setDialogConfig((prev) => ({ ...prev, visible: false }));
  const hideOptionsMenu = () =>
    setOptionsMenu((prev) => ({ ...prev, visible: false }));

  const backgroundRef = useRef(null);

  const { group, isLoading, removeMember, updateMemberRole, isAdmin, isOwner } =
    useGroup(id);

  if (isLoading || !group) {
    return (
      <View
        style={[styles.container, { backgroundColor: theme.colors.background }]}
      >
        <View style={styles.centerContent}>
          <ActivityIndicator size="large" />
          <Text
            variant="bodyMedium"
            style={{ marginTop: 16, color: theme.colors.onSurfaceVariant }}
          >
            {t("members.loading")}
          </Text>
        </View>
      </View>
    );
  }

  return (
    <>
      <BlurTargetView ref={backgroundRef} style={styles.container}>
        <CustomHeader
          title={`${t("groupSettings.members")} (${group.members.length})`}
          showBackButton={true}
        />

        <View
          style={[
            styles.container,
            { backgroundColor: theme.colors.background },
          ]}
        >
          <ScrollView
            style={styles.scrollView}
            contentContainerStyle={[
              styles.content,
              { paddingBottom: 24 + insets.bottom },
            ]}
            showsVerticalScrollIndicator={false}
          >
            <Surface
              style={[
                styles.membersCard,
                {
                  backgroundColor: theme.colors.surface,
                  borderColor: theme.colors.secondaryContainer,
                  borderWidth: 1,
                },
              ]}
              elevation={1}
            >
              {group.members.map((member, index) => {
                const isMemberOwner = member.role === "owner";
                const isMe = user?.id === member.user_id;

                // Reglas de permisos:
                // 1. El propietario puede gestionar a todos (menos a sí mismo)
                // 2. Admin puede gestionar a otros admins y miembros
                // 3. Nadie puede gestionar al propietario
                // 4. Uno no puede gestionarse a sí mismo
                const canManage =
                  (isOwner || (isAdmin && !isMemberOwner)) && !isMe;

                const showOptions = () => {
                  const actionOptions: MenuOption[] = [];

                  if (canManage) {
                    if (member.role === "member") {
                      actionOptions.push({
                        label: t("groupSettings.makeAdmin"),
                        icon: "shield-checkmark-outline",
                        action: () => {
                          setDialogConfig({
                            visible: true,
                            title: t("groupSettings.makeAdmin"),
                            message: t("groupSettings.promoteConfirm", {
                              name: member.display_name,
                            }),
                            confirmText: t("groupSettings.promote"),
                            type: "info",
                            onConfirm: async () => {
                              try {
                                await updateMemberRole(member.user_id, "admin");
                                showSnackbar(
                                  t("groupSettings.promoted"),
                                  "success",
                                );
                              } catch {
                                showSnackbar(
                                  t("groupSettings.roleUpdateFailed"),
                                  "error",
                                );
                              }
                            },
                          });
                        },
                      });
                    } else if (member.role === "admin") {
                      actionOptions.push({
                        label: t("groupSettings.removeAdmin"),
                        icon: "shield-outline",
                        action: () => {
                          setDialogConfig({
                            visible: true,
                            title: t("groupSettings.removeAdmin"),
                            message: t("groupSettings.demoteConfirm", {
                              name: member.display_name,
                            }),
                            confirmText: t("groupSettings.demote"),
                            type: "warning",
                            onConfirm: async () => {
                              try {
                                await updateMemberRole(
                                  member.user_id,
                                  "member",
                                );
                                showSnackbar(
                                  t("groupSettings.demoted"),
                                  "success",
                                );
                              } catch {
                                showSnackbar(
                                  t("groupSettings.roleUpdateFailed"),
                                  "error",
                                );
                              }
                            },
                          });
                        },
                      });
                    }

                    actionOptions.push({
                      label: t("groupSettings.kickFromGroup"),
                      icon: "person-remove-outline",
                      isDestructive: true,
                      action: () => {
                        setDialogConfig({
                          visible: true,
                          title: t("groupSettings.kick.title"),
                          message: t("groupSettings.kick.message", {
                            name: member.display_name,
                          }),
                          type: "error",
                          confirmText: t("groupSettings.kick.confirm"),
                          onConfirm: async () => {
                            try {
                              await removeMember(member.user_id);
                              showSnackbar(
                                t("groupSettings.kick.done"),
                                "success",
                              );
                            } catch {
                              showSnackbar(
                                t("groupSettings.kick.failed"),
                                "error",
                              );
                            }
                          },
                        });
                      },
                    });
                  }

                  if (actionOptions.length > 0) {
                    setOptionsMenu({
                      visible: true,
                      title: t("groupSettings.manageMember", {
                        name: member.display_name,
                      }),
                      options: actionOptions,
                    });
                  }
                };

                const isLast = index === group.members.length - 1;

                return (
                  <View
                    key={member.user_id}
                    style={[
                      styles.memberRow,
                      !isLast && {
                        borderBottomWidth: 1,
                        borderBottomColor: theme.colors.surfaceVariant,
                      },
                    ]}
                  >
                    <UserAvatar
                      uri={getMemberAvatarUrl(member)}
                      name={getMemberDisplayName(member)}
                      seed={getAvatarSeed(member.user_id, member.group_id)}
                      size="md"
                    />
                    <View style={styles.memberInfo}>
                      <Text
                        variant="bodyLarge"
                        style={{
                          fontWeight: "600",
                          color: theme.colors.onSurface,
                        }}
                      >
                        {member.display_name}{" "}
                        {isMe ? t("common.youParenthesis") : ""}
                      </Text>
                      <Text
                        variant="labelMedium"
                        style={{ color: theme.colors.primary, marginTop: 2 }}
                      >
                        {roleLabel(member.role)}
                      </Text>
                    </View>

                    {canManage && (
                      <TouchableOpacity
                        style={styles.optionsButton}
                        onPress={showOptions}
                      >
                        <Ionicons
                          name="ellipsis-horizontal"
                          size={20}
                          color={theme.colors.onSurfaceVariant}
                        />
                      </TouchableOpacity>
                    )}
                  </View>
                );
              })}
            </Surface>
          </ScrollView>
        </View>
      </BlurTargetView>

      <ConfirmDialog
        visible={dialogConfig.visible}
        title={dialogConfig.title}
        message={dialogConfig.message}
        type={dialogConfig.type}
        confirmText={dialogConfig.confirmText}
        onConfirm={dialogConfig.onConfirm}
        onCancel={hideDialog}
        showCancel={true}
        blurTargetRef={backgroundRef}
      />

      <OptionsMenu
        visible={optionsMenu.visible}
        title={optionsMenu.title}
        options={optionsMenu.options}
        onDismiss={hideOptionsMenu}
      />
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollView: {
    flex: 1,
  },
  content: {
    paddingHorizontal: 20,
    paddingTop: 0,
  },
  centerContent: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  membersCard: {
    borderRadius: 16,
    overflow: "hidden",
  },
  memberRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  memberInfo: {
    flex: 1,
    marginLeft: 14,
  },
  kickButton: {
    padding: 8,
  },
  optionsButton: {
    padding: 8,
  },
});
