import { ReactNode } from "react";
import { AlertDto } from "@/entities/alerts/model";
import { Badge } from "@tremor/react";
import { FieldHeader } from "@/shared/ui";
import { DynamicImageProviderIcon } from "@/components/ui";
import { FormattedContent } from "@/shared/ui/FormattedContent/FormattedContent";
import { Link } from "@/components/ui";
import { Button } from "@tremor/react";
import { ClipboardDocumentIcon } from "@heroicons/react/24/outline";
import { QuestionMarkCircleIcon } from "@heroicons/react/20/solid";
import { Tooltip } from "@/shared/ui";
import {
  useI18n,
  buildAlertDescriptionMarkdown,
  formatAlertMessage,
  localizeFieldName,
  localizeFacetName,
} from "@/shared/lib/i18n";
import { AiDiagnosisField, RawLogsField } from "../ui/alert-insight-fields";

/**
 * Get a nested value from an object using dot notation path
 * Supports paths like "labels.alertname" or "annotations.description"
 * Also supports array indices like "incident_dto.0.assignee"
 */
function getNestedValue(obj: any, path: string): any {
  if (!obj || !path) return undefined;

  const keys = path.split(".");
  let value = obj;

  for (const key of keys) {
    if (value === null || value === undefined) {
      return undefined;
    }

    // Handle array index access
    const arrayMatch = key.match(/^(\w+)\[(\d+)\]$/);
    if (arrayMatch) {
      const [, arrayKey, index] = arrayMatch;
      value = value[arrayKey]?.[parseInt(index, 10)];
    } else {
      value = value[key];
    }
  }

  return value;
}

/**
 * Format a field name for display (convert snake_case or camelCase to Title Case)
 */
function formatFieldName(fieldPath: string): string {
  // Take the last part of the path for the label
  const parts = fieldPath.split(".");
  const lastPart = parts[parts.length - 1];

  // Convert snake_case or camelCase to spaces
  return lastPart
    .replace(/([A-Z])/g, " $1")
    .replace(/_/g, " ")
    .replace(/^\w/, (c) => c.toUpperCase())
    .trim();
}

export type AlertSidebarFieldName =
  | "service"
  | "source"
  | "description"
  | "aiDiagnosis"
  | "rawLogs"
  | "message"
  | "labels"
  | "fingerprint"
  | "url"
  | "incidents"
  | "timeline"
  | "relatedServices";

export interface AlertSidebarFieldRendererProps {
  alert: AlertDto;
  providerName?: string;
  config?: any;
  handleCopyFingerprint?: (fingerprint: string) => void;
  handleCopyUrl?: (url: string | undefined) => void;
  onCommentSaved?: () => void;
}

export interface AlertSidebarFieldConfig {
  name: AlertSidebarFieldName;
  shouldRender: (alert: AlertDto) => boolean;
  render: (props: AlertSidebarFieldRendererProps) => ReactNode;
}

function SidebarServiceField({ alert }: { alert: AlertDto }) {
  const { t, locale } = useI18n();
  return (
    <p>
      <FieldHeader>{t("alerts.sidebar.service")}</FieldHeader>
      <Badge size="sm" color="gray">
        {localizeFacetName(alert.service || "", locale)}
      </Badge>
    </p>
  );
}

function SidebarSourceField({
  alert,
  providerName,
}: {
  alert: AlertDto;
  providerName?: string;
}) {
  const { t } = useI18n();
  const source = alert.source?.[0];
  const label =
    providerName ||
    (source?.toLowerCase() === "tencent-cls" ? "腾讯云 CLS" : source || "-");
  return (
    <p>
      <FieldHeader>{t("alerts.sidebar.source")}</FieldHeader>
      {source && (
        <DynamicImageProviderIcon
          src={`/icons/${source}-icon.png`}
          alt={source}
          providerType={source}
          width={24}
          height={24}
          className="inline-block w-6 h-6 mr-2"
        />
      )}
      <span>{label}</span>
    </p>
  );
}

function SidebarDescriptionField({ alert }: { alert: AlertDto }) {
  const { t, locale } = useI18n();
  const content = buildAlertDescriptionMarkdown(alert as any, locale);
  return (
    <div>
      <FieldHeader>{t("alerts.sidebar.description")}</FieldHeader>
      <FormattedContent content={content} format="markdown" className="text-sm" />
    </div>
  );
}

function SidebarMessageField({ alert }: { alert: AlertDto }) {
  const { t, locale } = useI18n();
  const readable = formatAlertMessage(alert as any, locale);
  return (
    <div>
      <FieldHeader>{t("alerts.sidebar.rawMessage")}</FieldHeader>
      <details>
        <summary className="cursor-pointer text-xs text-gray-500">
          {t("alerts.sidebar.expandRaw")}
        </summary>
        <p className="mt-2 whitespace-pre-wrap break-words text-xs text-gray-600">
          {readable}
        </p>
      </details>
    </div>
  );
}

function SidebarFingerprintField({
  alert,
  config,
  handleCopyFingerprint,
}: AlertSidebarFieldRendererProps) {
  const { t } = useI18n();
  return (
    <p>
      <FieldHeader className="flex items-center gap-1">
        {t("alerts.sidebar.fingerprint")}
        <Tooltip
          content={
            <>
              {t("alerts.sidebar.fingerprintHelp")}{" "}
              <Link
                href={`${
                  config?.KEEP_DOCS_URL || "https://docs.keephq.dev"
                }/overview/fingerprints`}
                className="text-white"
              >
                {t("alerts.sidebar.fingerprintDocs")}
              </Link>
            </>
          }
          className="z-[100]"
        >
          <QuestionMarkCircleIcon className="w-4 h-4" />
        </Tooltip>
      </FieldHeader>
      <div className="flex items-center gap-2">
        <span className="truncate max-w-[calc(100%-40px)] inline-block">
          {alert.fingerprint}
        </span>
        {handleCopyFingerprint && (
          <Button
            icon={ClipboardDocumentIcon}
            size="xs"
            color="orange"
            variant="light"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              handleCopyFingerprint(alert.fingerprint);
            }}
            tooltip={t("alerts.sidebar.copyFingerprint")}
          />
        )}
      </div>
    </p>
  );
}

function SidebarUrlField({
  alert,
  handleCopyUrl,
}: AlertSidebarFieldRendererProps) {
  const { t } = useI18n();
  return (
    <p>
      <FieldHeader>{t("alerts.sidebar.url")}</FieldHeader>
      <div className="flex items-center gap-2">
        <Link
          href={alert.url!}
          target="_blank"
          rel="noopener noreferrer"
          className="text-blue-600 hover:underline truncate max-w-[calc(100%-40px)] inline-block"
        >
          {alert.url}
        </Link>
        {handleCopyUrl && (
          <Button
            icon={ClipboardDocumentIcon}
            size="xs"
            color="orange"
            variant="light"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              handleCopyUrl(alert.url);
            }}
            tooltip={t("alerts.sidebar.copyUrl")}
          />
        )}
      </div>
    </p>
  );
}

function SidebarLabelsField({ alert }: { alert: AlertDto }) {
  const { t, locale } = useI18n();
  return (
    <div>
      <FieldHeader>{t("alerts.sidebar.labels")}</FieldHeader>
      <div className="flex flex-wrap gap-1">
        {Object.entries(alert.labels ?? {}).map(([key, value]) => (
          <Badge key={key} size="sm" color="gray">
            {`${localizeFieldName(key, locale)}=${typeof value === "object" ? JSON.stringify(value) : localizeFacetName(String(value), locale)}`}
          </Badge>
        ))}
      </div>
    </div>
  );
}

export const alertSidebarFieldsConfig: Record<
  AlertSidebarFieldName,
  AlertSidebarFieldConfig
> = {
  service: {
    name: "service",
    shouldRender: (alert) => !!alert.service,
    render: ({ alert }) => <SidebarServiceField alert={alert} />,
  },
  source: {
    name: "source",
    shouldRender: (alert) => !!alert.source && alert.source.length > 0,
    render: ({ alert, providerName }) => (
      <SidebarSourceField alert={alert} providerName={providerName} />
    ),
  },
  description: {
    name: "description",
    shouldRender: () => true,
    render: ({ alert }) => <SidebarDescriptionField alert={alert} />,
  },
  aiDiagnosis: {
    name: "aiDiagnosis",
    shouldRender: (alert) =>
      !!(alert.ai_diagnosis || alert.knot_diagnosis || alert.ai_diagnosis_status || alert.knot_status),
    render: ({ alert, onCommentSaved }) => (
      <AiDiagnosisField alert={alert} onCommentSaved={onCommentSaved} />
    ),
  },
  rawLogs: {
    name: "rawLogs",
    shouldRender: (alert) =>
      !!(alert.raw_logs || alert.raw_logs_status || alert.raw_logs_count),
    render: ({ alert }) => <RawLogsField alert={alert} />,
  },
  message: {
    name: "message",
    shouldRender: (alert) => !!alert.message,
    render: ({ alert }) => <SidebarMessageField alert={alert} />,
  },
  fingerprint: {
    name: "fingerprint",
    shouldRender: () => true,
    render: (props) => <SidebarFingerprintField {...props} />,
  },
  url: {
    name: "url",
    shouldRender: (alert) => !!alert.url,
    render: (props) => <SidebarUrlField {...props} />,
  },
  incidents: {
    name: "incidents",
    shouldRender: (alert) => !!alert.incident_dto,
    render: () => null,
  },
  labels: {
    name: "labels",
    shouldRender: (alert) =>
      !!alert.labels && Object.keys(alert.labels).length > 0,
    render: ({ alert }) => <SidebarLabelsField alert={alert} />,
  },
  timeline: {
    name: "timeline",
    shouldRender: () => true,
    render: () => null,
  },
  relatedServices: {
    name: "relatedServices",
    shouldRender: () => true,
    render: () => null,
  },
};

export function getEnabledFields(
  configuredFields: string[]
): AlertSidebarFieldName[] {
  return configuredFields.filter((field) =>
    Object.keys(alertSidebarFieldsConfig).includes(field)
  ) as AlertSidebarFieldName[];
}

/**
 * Get all custom fields that are not in the predefined field list
 */
export function getCustomFields(configuredFields: string[]): string[] {
  return configuredFields.filter(
    (field) => !Object.keys(alertSidebarFieldsConfig).includes(field)
  );
}

/**
 * Render a custom field from the alert object using dot notation path
 */
export function renderCustomField(
  alert: AlertDto,
  fieldPath: string
): ReactNode | null {
  const value = getNestedValue(alert as any, fieldPath);

  if (value === undefined || value === null || value === "") {
    return null;
  }

  const displayName = formatFieldName(fieldPath);

  // Format the value based on its type
  let displayValue: ReactNode;

  if (typeof value === "string") {
    // Check if it's a URL
    if (value.startsWith("http://") || value.startsWith("https://")) {
      displayValue = (
        <Link
          href={value}
          target="_blank"
          rel="noopener noreferrer"
          className="text-blue-600 hover:underline break-all"
        >
          {value}
        </Link>
      );
    } else {
      displayValue = <span className="break-words">{value}</span>;
    }
  } else if (typeof value === "number" || typeof value === "boolean") {
    displayValue = <span>{String(value)}</span>;
  } else if (Array.isArray(value)) {
    // Display arrays as comma-separated values or badges
    displayValue = (
      <div className="flex flex-wrap gap-1">
        {value.map((item, index) => (
          <Badge key={index} size="sm" color="gray">
            {typeof item === "object" ? JSON.stringify(item) : String(item)}
          </Badge>
        ))}
      </div>
    );
  } else if (typeof value === "object") {
    // Display objects as formatted JSON
    displayValue = (
      <pre className="text-xs bg-gray-50 p-2 rounded overflow-auto max-h-40">
        {JSON.stringify(value, null, 2)}
      </pre>
    );
  } else {
    displayValue = <span>{String(value)}</span>;
  }

  return (
    <p>
      <FieldHeader>{displayName}</FieldHeader>
      {displayValue}
    </p>
  );
}

