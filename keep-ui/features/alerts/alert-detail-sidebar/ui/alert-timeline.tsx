"use client";

import React, { useMemo, useState } from "react";
import { Subtitle, Button, Card, Title } from "@tremor/react";
import { ArrowPathIcon, ChatBubbleLeftRightIcon } from "@heroicons/react/24/outline";
import { AlertDto, AuditEvent } from "@/entities/alerts/model";
import { getInitials } from "@/components/navbar/UserAvatar";
import { DynamicImageProviderIcon } from "@/components/ui";
import {
  useI18n,
  localizeAuditEvent,
  getAlertTimestampForTimeline,
} from "@/shared/lib/i18n";
import { useApi } from "@/shared/lib/hooks/useApi";
import { FormattedContent } from "@/shared/ui/FormattedContent/FormattedContent";
import { showErrorToast, showSuccessToast } from "@/shared/ui";
import { Textarea } from "@tremor/react";
import { getAiDiagnosis } from "./alert-insight-fields";

const formatTimestamp = (timestamp: Date | string, locale: string) => {
  if (!timestamp) return "";
  const raw = timestamp.toString();
  const date = new Date(raw.endsWith("Z") ? raw : `${raw}Z`);
  if (Number.isNaN(date.getTime())) return raw;
  return date.toLocaleString(locale === "zh-CN" ? "zh-CN" : undefined, {
    hour12: false,
  });
};

type AlertTimelineProps = {
  alert: AlertDto | null;
  auditData: AuditEvent[];
  isLoading: boolean;
  onRefresh: () => void;
};

type TimelineEntry = {
  key: string;
  timestamp: string;
  action: string;
  description: string;
  userName?: string;
  userId?: string;
  kind: "audit" | "ai_diagnosis" | "comment";
  rawDescription?: string;
};

export const AlertTimeline: React.FC<AlertTimelineProps> = ({
  alert,
  auditData,
  isLoading,
  onRefresh,
}) => {
  const { t, locale } = useI18n();
  const api = useApi();
  const [commentOpen, setCommentOpen] = useState(false);
  const [comment, setComment] = useState("");
  const [saving, setSaving] = useState(false);

  const diagnosis = useMemo(
    () => (alert ? getAiDiagnosis(alert) : { text: "", status: "", agent: "", model: "", time: "" }),
    [alert]
  );

  const entries = useMemo<TimelineEntry[]>(() => {
    const rawAudits: AuditEvent[] = auditData?.length
      ? auditData
      : alert
        ? [
            {
              id: "default-trigger",
              user_id: "system",
              action: "Alert was triggered",
              description: "Alert received from provider with status firing",
              timestamp: alert.lastReceived as unknown as string,
              fingerprint: alert.fingerprint,
            },
          ]
        : [];

    const localized = rawAudits.map((entry, index) => {
      const isAiComment =
        entry.action.toLowerCase() === "a comment was added to the alert" &&
        (entry.description || "").includes("AI 诊断评论");
      const isComment =
        isAiComment ||
        entry.action.toLowerCase() === "a comment was added to the alert" ||
        entry.action.toLowerCase() === "a comment was removed from the alert";
      const loc = localizeAuditEvent(entry, locale);
      return {
        key: `${entry.id || index}-${index}`,
        timestamp: entry.timestamp as unknown as string,
        action: loc.action,
        description: loc.description,
        userName: entry.user_id,
        userId: entry.user_id,
        kind: isComment ? "comment" : "audit",
        rawDescription: entry.description,
      } as TimelineEntry;
    });

    if (diagnosis.text) {
      const diagTime =
        diagnosis.time ||
        getAlertTimestampForTimeline(alert) ||
        (alert?.lastReceived as unknown as string) ||
        "";
      localized.unshift({
        key: "ai-diagnosis-entry",
        timestamp: diagTime,
        action: t("alerts.sidebar.aiDiagnosis"),
        description: diagnosis.text,
        user_id: diagnosis.agent || "AI",
        userId: diagnosis.agent || "AI",
        kind: "ai_diagnosis",
      } as TimelineEntry);
    } else if (diagnosis.status === "failed") {
      localized.unshift({
        key: "ai-diagnosis-failed-entry",
        timestamp: diagnosis.time || (alert?.lastReceived as unknown as string) || "",
        action: t("alerts.sidebar.aiDiagnosis"),
        description: t("alerts.sidebar.aiDiagnosisFailed"),
        userName: diagnosis.agent || "AI",
        userId: diagnosis.agent || "AI",
        kind: "ai_diagnosis",
      });
    }

    return localized;
  }, [alert, auditData, diagnosis, locale, t]);

  const submitDiagnosisComment = async () => {
    if (!alert || !comment.trim() || saving) return;
    setSaving(true);
    try {
      await api.post("/alerts/enrich/note", {
        note: comment.trim(),
        fingerprint: alert.fingerprint,
        target: "ai_diagnosis",
      });
      setComment("");
      setCommentOpen(false);
      showSuccessToast(t("alerts.sidebar.aiDiagnosisCommentSuccess"));
      onRefresh();
    } catch (error) {
      showErrorToast(error, t("alerts.sidebar.aiDiagnosisCommentFailed"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex justify-between items-center">
        <Title>{t("timeline.title")}</Title>
        <div className="flex items-center gap-2">
          {diagnosis.text && (
            <Button
              icon={ChatBubbleLeftRightIcon}
              color="orange"
              variant="secondary"
              size="xs"
              onClick={() => setCommentOpen((v) => !v)}
            >
              {t("alerts.sidebar.aiDiagnosisComment")}
            </Button>
          )}
          <Button
            icon={ArrowPathIcon}
            color="orange"
            size="xs"
            disabled={isLoading}
            loading={isLoading}
            onClick={onRefresh}
            title={t("timeline.refresh")}
          />
        </div>
      </div>
      {diagnosis.text && commentOpen && (
        <Card className="p-3 space-y-2">
          <Textarea
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder={t("alerts.sidebar.aiDiagnosisCommentPlaceholder")}
            rows={3}
            className="text-sm"
          />
          <div className="flex justify-end gap-2">
            <Button
              size="xs"
              variant="secondary"
              color="gray"
              onClick={() => setCommentOpen(false)}
            >
              {t("alerts.sidebar.aiDiagnosisCommentCancel")}
            </Button>
            <Button
              size="xs"
              color="orange"
              loading={saving}
              disabled={!comment.trim() || saving}
              onClick={submitDiagnosisComment}
            >
              {t("alerts.sidebar.aiDiagnosisCommentSubmit")}
            </Button>
          </div>
        </Card>
      )}
      <Card className="max-h-[500px] overflow-y-auto overscroll-contain p-0">
        {isLoading ? (
          <div className="flex justify-center items-center h-full p-6">
            <p>{t("timeline.loading")}</p>
          </div>
        ) : (
          <div className="flex flex-col gap-4 p-4">
            {entries.map((entry) => {
              const isAi = entry.kind === "ai_diagnosis";
              const isComment = entry.kind === "comment";
              return (
                <div
                  key={entry.key}
                  className="flex items-start gap-3 min-w-0"
                >
                  {isAi ? (
                    <span className="relative inline-flex items-center justify-center w-9 h-9 overflow-hidden bg-orange-500 rounded-full flex-shrink-0 text-white text-xs font-semibold">
                      AI
                    </span>
                  ) : (entry.userId || "").toLowerCase() === "system" ? (
                    <DynamicImageProviderIcon
                      src="/icons/keep-icon.png"
                      alt="Keep Logo"
                      width={36}
                      height={36}
                      providerType="keep"
                      className="rounded-full flex-shrink-0"
                    />
                  ) : (
                    <span className="relative inline-flex items-center justify-center w-9 h-9 overflow-hidden bg-orange-400 rounded-full flex-shrink-0">
                      <span className="font-medium text-white text-xs">
                        {getInitials(entry.userId || entry.userName || "U")}
                      </span>
                    </span>
                  )}
                  <div className="flex flex-col gap-1 flex-grow min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Subtitle className="text-sm text-orange-500 font-semibold whitespace-normal break-words">
                        {entry.action}
                      </Subtitle>
                      {entry.timestamp && (
                        <span className="text-xs text-gray-500">
                          {formatTimestamp(entry.timestamp, locale)}
                        </span>
                      )}
                      {isComment && entry.userName && (
                        <span className="text-xs text-gray-500">
                          {entry.userName}
                        </span>
                      )}
                    </div>
                    {isAi ? (
                      <div className="min-w-0 break-words text-sm text-gray-700 prose prose-sm dark:prose-invert max-w-none prose-p:my-1 prose-pre:my-2 prose-table:text-xs">
                        <FormattedContent
                          content={entry.description}
                          format="markdown"
                          className="text-sm"
                        />
                      </div>
                    ) : (
                      <Subtitle className="text-xs whitespace-normal break-words text-gray-600">
                        {entry.description}
                      </Subtitle>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
};
