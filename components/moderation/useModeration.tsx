/**
 * Reportar y bloquear
 * Hoja para elegir el motivo de un reporte y diálogo para bloquear a un usuario.
 * La pantalla que lo usa pinta `moderationElement` y llama a `openReport` o `confirmBlock`.
 */

import React, { useCallback, useState } from "react";
import { StyleSheet } from "react-native";
import { Text, useTheme } from "react-native-paper";

import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { OptionsMenu } from "@/components/ui/OptionsMenu";
import { useSnackbar } from "@/components/ui/SnackbarContext";
import { useBlockedUsers } from "@/hooks/useBlockedUsers";
import {
  moderationService,
  REPORT_REASONS,
  ReportContentType,
  ReportReason,
} from "@/services/moderation.service";
import { t } from "@/lib/i18n";

export interface ReportTarget {
  contentType: ReportContentType;
  contentId?: string;
  userId: string;
  userName: string;
  groupId: string;
}

const reportTitle = (type: ReportContentType) =>
  ({
    message: t("moderation.reportMessage"),
    gallery_image: t("moderation.reportPhoto"),
    user: t("moderation.reportUser"),
  })[type];

export function useModeration(blurTarget?: React.RefObject<any>) {
  const theme = useTheme();
  const { showSnackbar } = useSnackbar();
  const { blockedIds, block } = useBlockedUsers();

  // El objetivo se conserva mientras la hoja se cierra, para que no se vacíe a media animación
  const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null);
  const [reportVisible, setReportVisible] = useState(false);
  const [blockTarget, setBlockTarget] = useState<{
    id: string;
    name: string;
  } | null>(null);

  const openReport = useCallback((target: ReportTarget) => {
    setReportTarget(target);
    setReportVisible(true);
  }, []);

  const confirmBlock = useCallback((userId: string, userName: string) => {
    setBlockTarget({ id: userId, name: userName });
  }, []);

  const submitReport = async (target: ReportTarget, reason: ReportReason) => {
    try {
      await moderationService.report({
        contentType: target.contentType,
        contentId: target.contentId,
        reportedUserId: target.userId,
        groupId: target.groupId,
        reason,
      });
      showSnackbar(t("moderation.reportThanks"), "success");
    } catch {
      showSnackbar(t("moderation.reportFailed"), "error");
    }
  };

  const handleBlock = async () => {
    if (!blockTarget) return;
    const { id, name } = blockTarget;
    try {
      await block(id);
      showSnackbar(t("moderation.blocked", { name }), "success");
    } catch {
      showSnackbar(t("moderation.blockFailed"), "error");
    }
  };

  const moderationElement = (
    <>
      <OptionsMenu
        visible={reportVisible}
        title={reportTarget ? reportTitle(reportTarget.contentType) : ""}
        header={
          <Text
            style={[
              styles.reportNote,
              { color: theme.colors.onSurfaceVariant },
            ]}
          >
            {t("moderation.reportNote", {
              name: reportTarget?.userName ?? t("moderation.otherPerson"),
            })}
          </Text>
        }
        options={REPORT_REASONS.map((reason) => ({
          label: t(`moderation.reasons.${reason.value}`),
          action: () => {
            if (reportTarget) submitReport(reportTarget, reason.value);
          },
        }))}
        onDismiss={() => setReportVisible(false)}
        blurTarget={blurTarget}
      />

      <ConfirmDialog
        visible={!!blockTarget}
        title={t("moderation.blockConfirm", { name: blockTarget?.name ?? "" })}
        message={t("moderation.blockMessage")}
        type="error"
        confirmText={t("moderation.block")}
        cancelText={t("common.cancel")}
        onConfirm={handleBlock}
        onCancel={() => setBlockTarget(null)}
        blurTargetRef={blurTarget}
      />
    </>
  );

  return {
    openReport,
    confirmBlock,
    blockedIds,
    moderationElement,
  };
}

const styles = StyleSheet.create({
  reportNote: {
    fontFamily: "Archivo-Regular",
    fontSize: 14,
    lineHeight: 20,
    paddingHorizontal: 6,
    marginTop: -6,
    marginBottom: 14,
  },
});
