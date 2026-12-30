export enum Severity {
  Critical = "critical",
  High = "high",
  Warning = "warning",
  Low = "low",
  Info = "info",
  Error = "error",
}

export const severityMapping: { [id: number]: string } = {
  1: Severity.Low,
  2: Severity.Info,
  3: Severity.Warning,
  4: Severity.High,
  5: Severity.Critical,
};

export const reverseSeverityMapping: { [id: string]: number } = {
  [Severity.Low]: 1,
  [Severity.Info]: 2,
  [Severity.Warning]: 3,
  [Severity.High]: 4,
  [Severity.Critical]: 5,
};

export enum Status {
  Firing = "firing",
  Resolved = "resolved",
  Acknowledged = "acknowledged",
  Suppressed = "suppressed",
  Pending = "pending",
}

export interface AlertDto {
  id: string;
  event_id: string;
  name: string;
  status: Status;
  lastReceived: Date;
  firingStartTime?: string | Date | null;
  startedAt?: string | Date | null;
  environment: string;
  isDuplicate?: boolean;
  duplicateReason?: string;
  service?: string;
  source: string[];
  message?: string;
  description?: string;
  description_format?: "markdown" | "html" | null;
  severity?: Severity;
  url?: string;
  imageUrl?: string;
  pushed: boolean;
  generatorURL?: string;
  fingerprint: string;
  deleted: boolean;
  dismissed: boolean;
  assignee?: string;
  ticket_url: string;
  ticket_status?: string;
  playbook_url?: string;
  providerId?: string;
  group?: boolean;
  note?: string;
  isNoisy?: boolean;
  enriched_fields: string[];
  incident?: string;
  incident_dto?: any[];
  alert_query?: string;
  labels?: Record<string, unknown> | null;
  region?: string;
  region_cn?: string;
  topic_id?: string;
  topic_name?: string;

  // From AlertWithIncidentLinkMetadataDto
  is_created_by_ai?: boolean;

  // AI root-cause diagnosis (new generic fields + legacy knot_* fields)
  ai_diagnosis?: string | null;
  ai_diagnosis_status?: string | null;
  ai_diagnosis_agent?: string | null;
  ai_diagnosis_model?: string | null;
  ai_diagnosis_time?: string | null;
  knot_diagnosis?: string | null;
  knot_status?: string | null;
  knot_profile?: string | null;
  knot_agent_name?: string | null;
  knot_model?: string | null;
  knot_reasoning_effort?: string | null;
  knot_conversation_id?: string | null;
  knot_triage_time?: string | null;
  knot_trigger_time?: string | null;
  knot_triage_elapsed_sec?: string | null;
  knot_updated_at?: string | null;

  // Raw logs fetched from the alert source (structured array or legacy string)
  raw_logs?: RawLogEntry[] | string | null;
  raw_logs_status?: string | null;
  raw_logs_count?: number | null;
  raw_logs_query?: string | null;
  raw_logs_error?: string | null;
  raw_logs_topic?: string | null;
  raw_logs_topic_name?: string | null;
  raw_logs_from?: number | null;
  raw_logs_to?: number | null;

}

export interface RawLogEntry {
  timestamp?: string;
  time?: number;
  source?: string;
  level?: string;
  message?: string;
  raw?: string;
  [key: string]: any;
}

export interface AlertToWorkflowExecution {
  workflow_id: string;
  workflow_execution_id: string;
  alert_fingerprint: string;
  workflow_status:
    | "timeout"
    | "in_progress"
    | "success"
    | "error"
    | "providers_not_configured";
  workflow_started: Date;
  event_id: string;
}

export const AlertKnownKeys = [
  "id",
  "name",
  "region",
  "region_cn",
  "status",
  "lastReceived",
  "isDuplicate",
  "duplicateReason",
  "source",
  "description",
  "severity",
  "pushed",
  "url",
  "event_id",
  "ticket_url",
  "playbook_url",
  "ack_status",
  "deleted",
  "assignee",
  "checkbox",
  "alertMenu",
  "group",
  "extraPayload",
  "note",
  "ai_diagnosis",
  "ai_diagnosis_status",
  "ai_diagnosis_agent",
  "ai_diagnosis_model",
  "ai_diagnosis_time",
  "knot_diagnosis",
  "knot_status",
  "knot_profile",
  "knot_agent_id",
  "knot_agent_name",
  "knot_model",
  "knot_reasoning_effort",
  "knot_conversation_id",
  "knot_trigger_time",
  "knot_triage_time",
  "knot_notify_time",
  "knot_triage_elapsed_sec",
  "knot_updated_at",
  "raw_logs",
  "raw_logs_status",
  "raw_logs_count",
  "raw_logs_query",
  "raw_logs_error",
  "raw_logs_topic",
  "raw_logs_topic_name",
  "raw_logs_from",
  "raw_logs_to",
];

export interface ViewedAlert {
  fingerprint: string;
  viewedAt: string;
}

export type AuditEvent = {
  id: string;
  user_id: string;
  action: string;
  description: string;
  timestamp: string;
  fingerprint: string;
  mentions?: CommentMentionDto[];
};

export interface CommentMentionDto {
  mentioned_user_id: string;
}

export interface AlertsQuery {
  cel?: string;
  offset?: number;
  limit?: number;
  sortOptions?: { sortBy: string; sortDirection?: "ASC" | "DESC" }[];
}
