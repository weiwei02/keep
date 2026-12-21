"use client";

import React, { useMemo, useState } from "react";
import { AlertDto, RawLogEntry } from "@/entities/alerts/model";
import { FieldHeader, showErrorToast, showSuccessToast } from "@/shared/ui";
import { FormattedContent } from "@/shared/ui/FormattedContent/FormattedContent";
import { useI18n } from "@/shared/lib/i18n";
import { useApi } from "@/shared/lib/hooks/useApi";
import { Button, Textarea } from "@tremor/react";

export function getAiDiagnosis(alert: AlertDto): {
  text: string;
  status: string;
  agent: string;
  model: string;
  time: string;
} {
  const text = String(
    alert.ai_diagnosis ?? alert.knot_diagnosis ?? ""
  ).trim();
  const status = String(
    alert.ai_diagnosis_status ?? alert.knot_status ?? ""
  ).trim();
  const agent = String(
    alert.ai_diagnosis_agent ?? alert.knot_agent_name ?? ""
  ).trim();
  const model = String(
    alert.ai_diagnosis_model ?? alert.knot_model ?? ""
  ).trim();
  const time = String(
    alert.ai_diagnosis_time ??
      alert.knot_triage_time ??
      alert.knot_updated_at ??
      ""
  ).trim();
  return { text, status, agent, model, time };
}

export function getRawLogEntries(alert: AlertDto): {
  entries: RawLogEntry[];
  status: string;
  count: number;
  query: string;
  error: string;
} {
  const raw = alert.raw_logs;
  let entries: RawLogEntry[] = [];
  if (Array.isArray(raw)) {
    entries = raw as RawLogEntry[];
  } else if (typeof raw === "string" && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      entries = Array.isArray(parsed)
        ? (parsed as RawLogEntry[])
        : [{ message: raw }];
    } catch {
      entries = [{ message: raw }];
    }
  }
  const count =
    typeof alert.raw_logs_count === "number" && alert.raw_logs_count > 0
      ? alert.raw_logs_count
      : entries.length;
  return {
    entries,
    status: String(alert.raw_logs_status ?? "").trim(),
    count,
    query: String(alert.raw_logs_query ?? "").trim(),
    error: String(alert.raw_logs_error ?? "").trim(),
  };
}

export function AiDiagnosisField({
  alert,
  onCommentSaved,
}: {
  alert: AlertDto;
  onCommentSaved?: () => void;
}) {
  const { t, locale } = useI18n();
  const api = useApi();
  const diagnosis = useMemo(() => getAiDiagnosis(alert), [alert]);
  const [showComment, setShowComment] = useState(false);
  const [comment, setComment] = useState("");
  const [saving, setSaving] = useState(false);

  if (!diagnosis.text && !diagnosis.status) {
    return null;
  }

  const submitComment = async () => {
    const note = comment.trim();
    if (!note || saving) return;
    setSaving(true);
    try {
      await api.post("/alerts/enrich/note", {
        note,
        fingerprint: alert.fingerprint,
        target: "ai_diagnosis",
      });
      setComment("");
      setShowComment(false);
      showSuccessToast(t("alerts.sidebar.aiDiagnosisCommentSuccess"));
      onCommentSaved?.();
    } catch (error) {
      showErrorToast(
        error,
        t("alerts.sidebar.aiDiagnosisCommentFailed")
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-2">
      <FieldHeader className="flex items-center justify-between gap-2">
        <span>{t("alerts.sidebar.aiDiagnosis")}</span>
        <Button
          size="xs"
          color="orange"
          variant="secondary"
          onClick={() => setShowComment((v) => !v)}
        >
          {t("alerts.sidebar.aiDiagnosisComment")}
        </Button>
      </FieldHeader>
      {diagnosis.text ? (
        <FormattedContent
          content={diagnosis.text}
          format="markdown"
          className="text-sm"
        />
      ) : (
        <p className="text-sm text-gray-500">
          {diagnosis.status === "failed"
            ? t("alerts.sidebar.aiDiagnosisFailed")
            : t("alerts.sidebar.aiDiagnosisEmpty")}
        </p>
      )}
      {(diagnosis.agent || diagnosis.model || diagnosis.time) && (
        <div className="text-xs text-gray-500">
          {[diagnosis.agent, diagnosis.model, diagnosis.time]
            .filter(Boolean)
            .join(" · ")}
        </div>
      )}
      {showComment && (
        <div className="rounded border border-gray-200 p-2 space-y-2">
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
              onClick={() => setShowComment(false)}
            >
              {t("alerts.sidebar.aiDiagnosisCommentCancel")}
            </Button>
            <Button
              size="xs"
              color="orange"
              loading={saving}
              disabled={!comment.trim() || saving}
              onClick={submitComment}
            >
              {t("alerts.sidebar.aiDiagnosisCommentSubmit")}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

export function RawLogsField({ alert }: { alert: AlertDto }) {
  const { t } = useI18n();
  const logs = useMemo(() => getRawLogEntries(alert), [alert]);
  const [expandedRaw, setExpandedRaw] = useState<Record<number, boolean>>({});

  return (
    <div className="space-y-2">
      <FieldHeader className="flex items-center gap-2">
        <span>{t("alerts.sidebar.rawLogs")}</span>
        {logs.count > 0 && (
          <span className="text-xs font-normal text-gray-500">
            {t("alerts.sidebar.rawLogsCount", { count: logs.count })}
          </span>
        )}
      </FieldHeader>
      {logs.query && (
        <p className="text-xs text-gray-500 break-all">
          {t("alerts.sidebar.rawLogsQuery")}: `{logs.query}`
        </p>
      )}
      {logs.error && (
        <p className="text-xs text-amber-600 break-all">
          {t("alerts.sidebar.rawLogsError")}: {logs.error}
        </p>
      )}
      {logs.entries.length === 0 ? (
        <p className="text-sm text-gray-500">
          {t("alerts.sidebar.rawLogsEmpty")}
        </p>
      ) : (
        <div className="max-h-72 overflow-y-auto space-y-2 rounded border border-gray-200 p-2">
          {logs.entries.map((entry, index) => (
            <div
              key={`${entry.time ?? index}-${index}`}
              className="rounded bg-gray-50 p-2 text-xs"
            >
              <div className="flex flex-wrap items-center gap-2 text-gray-500">
                {entry.timestamp && <span>{entry.timestamp}</span>}
                {entry.level && (
                  <span className="rounded bg-gray-200 px-1.5 py-0.5 font-medium text-gray-700">
                    {entry.level}
                  </span>
                )}
                {entry.source && <span>source: {entry.source}</span>}
              </div>
              <p className="mt-1 whitespace-pre-wrap break-words text-gray-800">
                {entry.message ||
                  entry.raw ||
                  JSON.stringify(entry)}
              </p>
              {entry.raw && entry.message && (
                <>
                  <button
                    type="button"
                    className="mt-1 text-blue-600 hover:underline"
                    onClick={() =>
                      setExpandedRaw((prev) => ({
                        ...prev,
                        [index]: !prev[index],
                      }))
                    }
                  >
                    {expandedRaw[index]
                      ? t("alerts.sidebar.rawLogsCollapse")
                      : t("alerts.sidebar.rawLogsExpand")}
                  </button>
                  {expandedRaw[index] && (
                    <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap break-all rounded bg-white p-2 text-[11px] text-gray-700">
                      {entry.raw}
                    </pre>
                  )}
                </>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
