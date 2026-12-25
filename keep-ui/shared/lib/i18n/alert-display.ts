import type { AlertDto } from "@/entities/alerts/model";
import type { Locale } from "./types";

export type AlertLike = Partial<AlertDto> & Record<string, any>;

const isZh = (locale: Locale) => locale === "zh-CN";

const REGION_LABELS: Record<string, { zh: string; en: string }> = {
  "ap-guangzhou": { zh: "广州", en: "Guangzhou" },
  "ap-beijing": { zh: "北京", en: "Beijing" },
  "ap-shanghai": { zh: "上海", en: "Shanghai" },
  "ap-chongqing": { zh: "重庆", en: "Chongqing" },
  "ap-nanjing": { zh: "南京", en: "Nanjing" },
  "ap-chengdu": { zh: "成都", en: "Chengdu" },
  "ap-hongkong": { zh: "香港", en: "Hong Kong" },
  "ap-singapore": { zh: "新加坡", en: "Singapore" },
  "ap-tokyo": { zh: "东京", en: "Tokyo" },
  "ap-seoul": { zh: "首尔", en: "Seoul" },
  "ap-jakarta": { zh: "雅加达", en: "Jakarta" },
  "ap-bangkok": { zh: "曼谷", en: "Bangkok" },
  "eu-frankfurt": { zh: "法兰克福", en: "Frankfurt" },
  "na-ashburn": { zh: "弗吉尼亚（美东）", en: "Virginia (US East)" },
  "na-siliconvalley": { zh: "硅谷（美西）", en: "Silicon Valley (US West)" },
};

export function regionLabel(region: string | null | undefined, locale: Locale = "zh-CN"): string {
  const raw = (region ?? "").trim();
  if (!raw) return "";
  const hit = REGION_LABELS[raw.toLowerCase()];
  if (hit) {
    return isZh(locale)
      ? `${hit.zh}（${raw}）`
      : `${hit.en} (${raw})`;
  }
  return raw;
}


export function isZiyanAlert(alert: AlertLike | null | undefined): boolean {
  if (!alert) return false;
  const name = String(alert.name ?? alert.title_cn ?? "");
  if (name.includes("[自研]") || name.includes("自研")) return true;
  const topic = String(
    alert.topic_name ??
      (alert.labels && typeof alert.labels === "object"
        ? (alert.labels as Record<string, unknown>).topic_name
        : "") ??
      ""
  );
  return /-zy-|_zy_|-zy$/i.test(topic);
}

export function alertRegionLabel(
  alert: AlertLike | null | undefined,
  locale: Locale = "zh-CN"
): string {
  if (!alert) return "";
  const code = String(alert.region ?? alert.labels?.region ?? "").trim();
  const cn = String(alert.region_cn ?? alert.labels?.region_cn ?? "").trim();
  // Prefer already-correct collector labels such as 广州自研.
  if (cn && cn.includes("自研")) {
    return code && !cn.includes(code) ? (isZh(locale) ? `${cn}（${code}）` : `${cn} (${code})`) : cn;
  }
  const baseSource = code || cn;
  let label = regionLabel(baseSource, locale);
  if (!label) return "";
  if (isZiyanAlert(alert) && !label.includes("自研")) {
    // 广州（ap-guangzhou） -> 广州自研（ap-guangzhou）
    if (isZh(locale)) {
      label = label.replace(/^([^（(]+)/, "$1自研");
    } else {
      label = label.replace(/^([^(]+)/, "$1 Ziyan");
    }
  }
  return label;
}


const SEVERITY_LABELS: Record<string, { zh: string; en: string }> = {
  critical: { zh: "致命", en: "Critical" },
  high: { zh: "高危", en: "High" },
  warning: { zh: "警告", en: "Warning" },
  warn: { zh: "警告", en: "Warning" },
  info: { zh: "提示", en: "Info" },
  low: { zh: "低危", en: "Low" },
  error: { zh: "错误", en: "Error" },
  p0: { zh: "P0 致命", en: "P0 Critical" },
  p1: { zh: "P1 警告", en: "P1 Warning" },
  p2: { zh: "P2 提示", en: "P2 Info" },
  "1": { zh: "低危", en: "Low" },
  "2": { zh: "提示", en: "Info" },
  "3": { zh: "警告", en: "Warning" },
  "4": { zh: "高危", en: "High" },
  "5": { zh: "致命", en: "Critical" },
};

export function localizeSeverity(
  severity: string | null | undefined,
  locale: Locale = "zh-CN"
): string {
  const raw = String(severity ?? "").trim();
  if (!raw) return "";
  const hit = SEVERITY_LABELS[raw.toLowerCase()];
  return hit ? (isZh(locale) ? hit.zh : hit.en) : raw;
}

const STATUS_LABELS: Record<string, { zh: string; en: string }> = {
  firing: { zh: "告警中", en: "Firing" },
  resolved: { zh: "已恢复", en: "Resolved" },
  acknowledged: { zh: "已确认", en: "Acknowledged" },
  suppressed: { zh: "已抑制", en: "Suppressed" },
  pending: { zh: "待处理", en: "Pending" },
  deleted: { zh: "已删除", en: "Deleted" },
  merged: { zh: "已合并", en: "Merged" },
  maintenance: { zh: "维护中", en: "Maintenance" },
  expired: { zh: "已过期", en: "Expired" },
};

export function localizeStatus(
  status: string | null | undefined,
  locale: Locale = "zh-CN"
): string {
  const raw = String(status ?? "").trim();
  if (!raw) return "";
  const hit = STATUS_LABELS[raw.toLowerCase()];
  return hit ? (isZh(locale) ? hit.zh : hit.en) : raw;
}

const FACET_LABELS: Record<string, { zh: string; en: string }> = {
  severity: { zh: "级别", en: "Severity" },
  status: { zh: "状态", en: "Status" },
  source: { zh: "来源", en: "Source" },
  incident: { zh: "故障事件", en: "Incident" },
  assignee: { zh: "负责人", en: "Assignee" },
  dismissed: { zh: "忽略状态", en: "Dismissed" },
  service: { zh: "所属服务", en: "Service" },
  environment: { zh: "环境", en: "Environment" },
  region: { zh: "地域", en: "Region" },
  region_cn: { zh: "地域", en: "Region" },
  tier: { zh: "告警等级", en: "Tier" },
  business: { zh: "业务线", en: "Business" },
  module: { zh: "所属模块", en: "Module" },
  topic_name: { zh: "日志主题", en: "Topic" },
  noise: { zh: "噪声", en: "Noise" },
  alertmenu: { zh: "操作", en: "Actions" },
  name: { zh: "名称", en: "Name" },
  description: { zh: "描述", en: "Description" },
  lastreceived: { zh: "最近接收", en: "Last Received" },
  extrapayload: { zh: "扩展载荷", en: "Extra Payload" },
  labels: { zh: "标签", en: "Labels" },
  fingerprint: { zh: "指纹", en: "Fingerprint" },
  url: { zh: "链接", en: "URL" },
  providertype: { zh: "数据源类型", en: "Provider Type" },
  providerid: { zh: "数据源", en: "Provider" },
  "linked incident": { zh: "关联事件", en: "Linked incident" },
  cubemaster: { zh: "CubeMaster", en: "CubeMaster" },
  cubelet: { zh: "Cubelet", en: "Cubelet" },
  cubeproxy: { zh: "CubeProxy", en: "CubeProxy" },
  storage: { zh: "存储", en: "Storage" },
  template: { zh: "模板/快照", en: "Template" },
  host: { zh: "母机", en: "Host" },
  network: { zh: "网络", en: "Network" },
  other: { zh: "其他", en: "Other" },
  shared: { zh: "共享底座", en: "Shared" },
  none: { zh: "无", en: "None" },
};

export function localizeFacetName(name: string, locale: Locale = "zh-CN"): string {
  const raw = (name ?? "").trim();
  if (!raw) return "";
  const lower = raw.toLowerCase();
  const hit = FACET_LABELS[lower];
  if (hit) return isZh(locale) ? hit.zh : hit.en;
  const sev = SEVERITY_LABELS[lower];
  if (sev) return isZh(locale) ? sev.zh : sev.en;
  const st = STATUS_LABELS[lower];
  if (st) return isZh(locale) ? st.zh : st.en;
  if (lower === "true") return isZh(locale) ? "是" : "Yes";
  if (lower === "false") return isZh(locale) ? "否" : "No";
  return raw;
}

const FIELD_LABELS: Record<string, string> = {
  region: "地域",
  region_cn: "地域",
  tier: "告警等级",
  business: "业务线",
  module: "所属模块",
  service: "所属服务",
  service_domain: "服务域",
  owner_team: "归属团队",
  oncall_group: "值班组",
  sop_category: "运维分类",
  biz_sla_tier: "SLA 等级",
  environment: "环境",
  topic_name: "日志主题",
  topic_id: "日志主题 ID",
  alarm_id: "CLS 策略 ID",
  sandbox_id: "沙箱 ID",
  app_id: "AppId",
  checkpoint_id: "Checkpoint",
  local_ip: "节点 IP",
  host_ip: "节点 IP",
  host: "母机",
  ip: "节点 IP",
  err_code: "错误码",
  err_msg: "错误信息",
  fail_cnt: "失败次数",
  failed_calls: "失败调用数",
  failedcount: "失败数",
  errorcount: "错误数",
  fatalcounts: "致命错误数",
  trigger_count: "触发次数",
  duration_min: "持续分钟",
  cubelet_version: "Cubelet 版本",
  calleecluster: "被调集群",
  callee_cluster: "被调集群",
  cluster: "集群",
  clusterid: "集群 ID",
  template_id: "模板 ID",
  exit_code: "退出码",
  exit_reason: "退出原因",
  fail_stage: "失败阶段",
  last_status: "最后状态",
  err_tail: "错误堆栈",
  err_line: "错误摘要",
  attempt_cnt: "尝试次数",
  site: "错误点/挂载点",
  p99_ms: "P99 延迟（毫秒）",
  detach_fail_pct: "删盘失败率（%）",
  alloc_pct: "配额分配率（%）",
  slow_cnt: "慢请求数",
  ratio: "环比倍数",
  hosts: "受影响母机数",
  cnt: "命中次数",
  type: "类型",
  tenant_id: "租户",
  fingerprint: "指纹",
  alert_hash: "告警哈希",
  id: "ID",
  record_id: "记录 ID",
};

export function localizeFieldName(name: string, locale: Locale = "zh-CN"): string {
  const raw = (name ?? "").trim();
  if (!raw) return "";
  const key = raw.replace(/^group_\$?\d*\.?/, "").replace(/^\$?\d*\./, "");
  const hit = FIELD_LABELS[key.toLowerCase()];
  if (hit && isZh(locale)) return hit;
  return key;
}

const ALERT_NAME_REPLACEMENTS: Array<[RegExp, string]> = [
  [/\bI\/O error\b/gi, "I/O 错误"],
  [/\bInput\/output error\b/gi, "输入/输出错误"],
  [/\bno more resource\b/gi, "资源不足"],
  [/\bhung task\b/gi, "任务阻塞"],
  [/\bdead container\b/gi, "容器异常退出"],
  [/\bCPU quota\b/gi, "CPU 配额"],
  [/mem使用率异常/gi, "内存使用率异常"],
  [/attach盘/gi, "挂载盘"],
  [/AddDisk失败/gi, "挂载磁盘失败"],
  [/\bDeadline Context\b/gi, "请求超时"],
  [/RPC接口异常/gi, "RPC 接口异常"],
  [/\bP99延迟超过1s\b/gi, "P99 延迟超过 1 秒"],
  [/cache节点/gi, "缓存节点"],
  [/FATAL日志异常/gi, "致命日志异常"],
  [/\bmetaserver\b/gi, "元数据服务"],
  [/\bimage-agent\b/gi, "镜像服务"],
  [/\bCube-NetworkAlert\b/gi, "Cube 网络告警"],
  [/\bcubelet\b/gi, "Cubelet"],
  [/\bcubemaster\b/gi, "CubeMaster"],
  [/\bcubeproxy\b/gi, "CubeProxy"],
  [/\btcbs\b/gi, "TCBS"],
  [/\bturbocfs\b/gi, "TurboCFS"],
  [/\bredis\b/gi, "Redis"],
  [/\bv2\b/gi, "V2"],
  [/\btke\b/gi, "TKE"],
  [/\bIO\b/g, "I/O"],
  [/\bcopy\b/gi, "副本"],
];

export function localizeAlertName(name: string | null | undefined, locale: Locale = "zh-CN"): string {
  const raw = (name ?? "").trim();
  if (!raw || !isZh(locale)) return raw;
  let out = raw;
  for (const [re, replacement] of ALERT_NAME_REPLACEMENTS) {
    out = out.replace(re, replacement);
  }
  out = out
    .replace(/\s*-\s*/g, " - ")
    .replace(/\(\s*/g, "（")
    .replace(/\s*\)/g, "）")
    .replace(/\s+/g, " ")
    .trim();
  return out;
}

const METRIC_LABELS: Record<string, string> = {
  __QUERYCOUNT__: "命中日志数",
  errorcounts: "错误次数",
  fatalcounts: "致命错误数",
  fail_cnt: "失败次数",
  failed_calls: "失败调用数",
  failedcount: "失败数",
  err_cnt: "错误数",
  cubelet_fatal_cnt: "致命日志数",
  ratio: "环比倍数",
  p99_ms: "P99 延迟（毫秒）",
  p99: "P99 延迟（毫秒）",
  alloc_pct: "配额分配率（%）",
  tcbs_slow_io_cnt: "慢 I/O 次数",
  local_max_lat_us: "最大 I/O 延迟（微秒）",
  cos_max_lat_us: "最大 I/O 延迟（微秒）",
  failed_pause: "暂停失败次数",
  failed_resume: "恢复失败次数",
  failed_distinct_instance_count: "失败实例数",
  failed_pause_instance_count: "暂停失败实例数",
  failed_resume_instance_count: "恢复失败实例数",
  pause_success_rate: "暂停成功率",
  resume_success_rate: "恢复成功率",
  final_fail: "最终失败数",
  final_success_rate: "最终成功率",
  detach_fail_pct: "删盘失败率（%）",
  slow_cnt: "慢请求数",
  hosts: "受影响母机数",
  cnt: "命中次数",
  type: "类型",
  calleecluster: "被调集群",
  cluster: "集群",
  clusterid: "集群 ID",
  exit_code: "退出码",
  success_rate: "成功率",
};

export function humanizeTrigger(trigger: string | null | undefined, locale: Locale = "zh-CN"): string {
  const raw = (trigger ?? "").trim();
  if (!raw) return isZh(locale) ? "未提供" : "Not provided";
  if (!isZh(locale)) return raw;

  let s = raw;
  // Drop trailing group detail list such as [$1.app_id=...,$1.err_msg=...].
  s = s.replace(/\s*\[([^\[\]]*)\]\s*$/, (match, inner: string) => {
    if (inner.includes("=")) {
      return "";
    }
    return match;
  });
  // Unwrap metric references: [$1.失败请求数] -> 失败请求数
  s = s.replace(/\[\s*\$\d+\.([^\]]+?)\s*\]/g, "$1");
  s = s.replace(/\$\d+\./g, "");
  s = s.replace(/[A-Za-z_][A-Za-z0-9_]*/g, (id) => {
    const hit = METRIC_LABELS[id.toLowerCase()];
    return hit ?? id;
  });
  s = s
    .replace(/&&/g, " 且 ")
    .replace(/\|\|/g, " 或 ");
  // Protect multi-character operators before replacing single > / <.
  s = s
    .replace(/>=/g, "\u0001")
    .replace(/<=/g, "\u0002")
    .replace(/==/g, "\u0003")
    .replace(/!=/g, "\u0004");
  s = s
    .replace(/>/g, " > ")
    .replace(/</g, " < ")
    .replace(/\u0001/g, " ≥ ")
    .replace(/\u0002/g, " ≤ ")
    .replace(/\u0003/g, " = ")
    .replace(/\u0004/g, " ≠ ");
  s = s
    .replace(/\(\s+/g, "(")
    .replace(/\s+\)/g, ")")
    .replace(/\s+/g, " ")
    .trim();
  return s || raw;
}

function cleanValue(value: unknown): string {
  if (value === null || value === undefined) return "";
  const s = String(value).trim();
  if (!s || ["-", "<nil>", "null", "nil", "none", "[]", "{}"].includes(s.toLowerCase())) {
    return "";
  }
  return s;
}

function getField(alert: AlertLike, key: string): string {
  const direct = cleanValue(alert[key]);
  if (direct) return direct;
  const labels = alert.labels as Record<string, unknown> | null | undefined;
  if (labels && typeof labels === "object") {
    return cleanValue(labels[key]);
  }
  return "";
}

function mapEnvironment(value: string, locale: Locale): string {
  if (!isZh(locale)) return value;
  const map: Record<string, string> = {
    prod: "生产",
    production: "生产",
    staging: "预发",
    test: "测试",
    dev: "开发",
  };
  return map[value.toLowerCase()] ?? value;
}

function mapModule(value: string, locale: Locale): string {
  if (!isZh(locale)) return value;
  const map: Record<string, string> = {
    cubemaster: "CubeMaster",
    cubelet: "Cubelet",
    cubeproxy: "CubeProxy",
    storage: "存储",
    template: "模板/快照",
    host: "母机",
    network: "网络",
    other: "其他",
  };
  return map[value.toLowerCase()] ?? value;
}

function isProductBusiness(value: string): boolean {
  const lower = value.trim().toLowerCase();
  if (!lower) return false;
  return !["shared", "共享底座", "other", "unknown", "default", "none", "-", "null"].includes(lower);
}

function mapBusiness(value: string, locale: Locale): string {
  if (!isProductBusiness(value)) return "";
  const map: Record<string, string> = {
    workbuddy: "WorkBuddy",
    ags: "AGS",
    scf: "SCF",
    eks: "EKS",
    cubebox: "CubeBox",
  };
  return map[value.trim().toLowerCase()] ?? value.trim();
}

function extractExplicitAppIds(alert: AlertLike, locale: Locale): string {
  const seen = new Set<string>();
  const ids: string[] = [];
  const addToken = (raw: unknown) => {
    if (raw == null) return;
    if (Array.isArray(raw)) {
      raw.forEach(addToken);
      return;
    }
    const text = String(raw).trim();
    if (!text) return;
    for (const part of text.split(/[,，\s]+/)) {
      const cleaned = part.trim();
      if (
        !cleaned ||
        cleaned === "0" ||
        cleaned === "-" ||
        /^(null|nil|<nil>|none|undefined)$/i.test(cleaned) ||
        seen.has(cleaned)
      ) {
        continue;
      }
      seen.add(cleaned);
      ids.push(cleaned);
    }
  };

  // Only show exact alert-level AppId fields; never infer from sampled raw_logs.
  for (const k of ["app_id", "app_ids", "AppId"]) {
    addToken(getField(alert, k));
  }

  if (ids.length === 0) return "";
  if (ids.length <= 8) return ids.join(", ");
  const head = ids.slice(0, 8).join(", ");
  return isZh(locale) ? `${head} 等共 ${ids.length} 个` : `${head} (${ids.length} total)`;
}

function mapServiceDomain(value: string, locale: Locale): string {
  if (!isZh(locale)) return value;
  const map: Record<string, string> = {
    "data-plane": "数据面",
    "control-plane": "控制面",
  };
  return map[value.toLowerCase()] ?? value;
}

function mapSlaTier(value: string, locale: Locale): string {
  if (!isZh(locale)) return value;
  const map: Record<string, string> = {
    standard: "标准",
    critical: "核心",
    high: "高",
    medium: "中",
    low: "低",
  };
  return map[value.toLowerCase()] ?? value;
}

function mapSopCategory(value: string, locale: Locale): string {
  if (!isZh(locale)) return value;
  const map: Record<string, string> = {
    "sandbox-lifecycle": "沙箱生命周期",
    "network-connectivity": "网络连通性",
    "storage-io": "存储 I/O",
    "control-plane": "控制面",
  };
  return map[value.toLowerCase()] ?? value;
}

type Explanation = {
  what: string;
  impact: string;
  suggestion: string;
};

export function getAlertExplanation(alert: AlertLike, locale: Locale = "zh-CN"): Explanation {
  const name = (alert.name ?? "").toLowerCase();
  const topic = (getField(alert, "topic_name") || "").toLowerCase();
  const zh = isZh(locale);

  const regionText = alertRegionLabel(alert, locale) || cleanValue(alert.region_cn) || (cleanValue(alert.region) ? regionLabel(cleanValue(alert.region), locale) : "");
  const regionShort = regionText.replace(/（.*）$/, "").replace(/ \(.*\)$/, "");
  const tierRaw = getField(alert, "tier");
  const severityRaw = String(alert.severity ?? "");
  const tierText = tierRaw ? localizeSeverity(tierRaw, locale) : localizeSeverity(severityRaw, locale);
  const tierLabel = tierRaw && /^P\d/i.test(tierRaw) && severityRaw
    ? `${tierRaw.toUpperCase()} ${localizeSeverity(severityRaw, locale)}`
    : tierText
      ? /^P\d/i.test(tierText)
        ? tierText
        : `${tierText}级`
      : zh
        ? "告警"
        : "alert";
  const suffix = zh
    ? `${regionShort ? `${regionShort}，` : ""}${tierLabel}`
    : `${regionShort ? `${regionShort}, ` : ""}${tierLabel}`;

  const pick = (whatZh: string, whatEn: string, impactZh: string, impactEn: string, suggestionZh: string, suggestionEn: string): Explanation => ({
    what: zh ? `${whatZh}（${suffix}）` : `${whatEn} (${suffix})`,
    impact: zh ? impactZh : impactEn,
    suggestion: zh ? suggestionZh : suggestionEn,
  });

  if (/(暂停|恢复|快照|checkpoint|pause|resume)/.test(name) || /(暂停|恢复|快照|checkpoint)/.test(topic)) {
    const isPause = /(暂停|pause)/.test(name) && !/(恢复|resume)/.test(name);
    const isResume = /(恢复|resume)/.test(name);
    const isSnapshot = /(快照|checkpoint)/.test(name);
    const whatZh = isPause
      ? "沙箱暂停失败"
      : isSnapshot
        ? "沙箱快照/Checkpoint 异常"
        : isResume
          ? "沙箱恢复失败"
          : "沙箱暂停/恢复流程异常";
    const whatEn = isPause ? "Sandbox pause failed" : isSnapshot ? "Snapshot/checkpoint issue" : "Sandbox resume failed";
    return pick(
      whatZh,
      whatEn,
      "可能导致沙箱无法正常暂停、恢复或从快照启动，影响依赖 Checkpoint 的业务。",
      "Sandboxes may fail to pause, resume, or start from checkpoints.",
      "核对沙箱与 Checkpoint 状态、Cubelet 恢复日志、底层存储（TCBS/快照文件）及超时配置。",
      "Check sandbox/checkpoint status, Cubelet logs, storage and timeout settings."
    );
  }

  const combinedText = name + " " + topic;
  const storageSpecific = /(tcbs|turbocfs|盘|erofs|存储|挂载|镜像|image-agent|cache|cosfs|cbs|cfs|磁盘)/.test(combinedText);
  if (storageSpecific || (/(i\/o|\bio\b)/.test(combinedText) && !/母机/.test(combinedText))) {
    let whatZh = "存储或磁盘 I/O 异常";
    let whatEn = "Storage or disk I/O issue";
    if (/(tcbs|cbs)/.test(name + " " + topic)) {
      whatZh = "TCBS 云盘创建、挂载或读写异常";
      whatEn = "TCBS disk create/attach/IO issue";
    } else if (/turbocfs/.test(name + " " + topic)) {
      whatZh = "TurboCFS 客户端、挂载或 I/O 异常";
      whatEn = "TurboCFS client/mount/IO issue";
    } else if (/(镜像|image-agent|erofs|cache)/.test(name + " " + topic)) {
      whatZh = "镜像加速或模板服务异常";
      whatEn = "Image acceleration/template service issue";
    }
    return pick(
      whatZh,
      whatEn,
      "可能导致沙箱创建/恢复失败、读写变慢或实例不可用。",
      "Sandbox creation/restore or disk IO may be impacted.",
      "检查存储服务状态、网络链路、磁盘容量/挂载与节点 I/O 延迟。",
      "Check storage health, network, capacity/mounts and node IO latency."
    );
  }

  if (/(创建|create)/.test(name)) {
    const rate = /(成功率|success)/.test(name);
    const latency = /(耗时|时延|latency|delay)/.test(name);
    return pick(
      rate ? "沙箱创建成功率下降" : latency ? "沙箱创建耗时异常" : "沙箱创建失败",
      rate ? "Sandbox creation success rate dropped" : latency ? "Sandbox creation is slow" : "Sandbox creation failed",
      "可能导致新沙箱创建失败、变慢或入口成功率下降。",
      "New sandboxes may fail to create or become slow.",
      "检查 CubeMaster/Cubelet 创建日志、资源配额、母机状态、网络与存储挂载。",
      "Check CubeMaster/Cubelet logs, quotas, host state, network and storage mounts."
    );
  }

  if (/(删除|销毁|delete|destroy)/.test(name)) {
    return pick(
      "沙箱删除/销毁异常",
      "Sandbox delete/destroy issue",
      "可能导致实例残留、资源回收失败或删除成功率下降。",
      "Sandbox cleanup may fail and leave resources behind.",
      "检查 CubeMaster/Cubelet 删除日志、资源释放状态与下游存储清理。",
      "Check delete logs, resource release and storage cleanup."
    );
  }

  if (/(网络|网关|拨测|丢包|network|会话|ping)/.test(name + " " + topic)) {
    return pick(
      "网络探测、网关或母机网络会话异常",
      "Network probe/gateway/session issue",
      "可能导致跨节点通信、网关转发或拨测可用性下降。",
      "Cross-node traffic, gateway forwarding or probes may fail.",
      "检查网关/母机网络链路、丢包率、路由与会话状态。",
      "Check gateway/host links, packet loss, routes and sessions."
    );
  }

  if (/(母机|hung|vmm|hypervisor|oom|内存|mem|cpu|quota|容器|container|宿主机|内核)/.test(name + " " + topic)) {
    let whatZh = "母机/宿主机资源或进程异常";
    let whatEn = "Host resource or process issue";
    if (/hung task/.test(name)) {
      whatZh = "母机内核任务阻塞（hung task）";
      whatEn = "Host kernel task blocked (hung task)";
    } else if (/oom/.test(name)) {
      whatZh = "实例内存溢出（OOM）";
      whatEn = "Instance out of memory (OOM)";
    } else if (/(cpu|quota)/.test(name)) {
      whatZh = "CPU 配额或使用率异常";
      whatEn = "CPU quota/usage anomaly";
    } else if (/(mem|内存)/.test(name)) {
      whatZh = "内存使用率异常";
      whatEn = "Memory usage anomaly";
    } else if (/(dead container|容器)/.test(name)) {
      whatZh = "容器运行状态异常";
      whatEn = "Container state anomaly";
    }
    return pick(
      whatZh,
      whatEn,
      "可能导致母机上沙箱创建、运行或恢复异常，甚至影响同母机实例。",
      "Sandboxes on the host may fail to create, run or restore.",
      "检查母机内核/系统日志、CPU/内存/配额、容器运行时与相关进程状态。",
      "Check host kernel/system logs, CPU/memory/quota, runtime and processes."
    );
  }

  if (/(元数据|metadata|redis|对账|容量|同比|预警)/.test(name + " " + topic)) {
    return pick(
      "控制面元数据、Redis、容量或实例对账异常",
      "Control-plane metadata/Redis/capacity anomaly",
      "可能导致调度、状态同步或容量水位异常。",
      "Scheduling, state sync or capacity monitoring may be affected.",
      "检查元数据服务、Redis 时延、实例对账结果与集群容量水位。",
      "Check metadata service, Redis latency, reconciliation and capacity."
    );
  }

  if (/(成功率|时延|耗时|环比|业务侧|错误|异常|失败)/.test(name)) {
    return pick(
      "业务请求成功率、时延或错误数异常",
      "Request success rate, latency or error anomaly",
      "可能影响用户请求的可用性或响应时间。",
      "User requests may experience failures or higher latency.",
      "检查对应业务日志、错误码分布、下游依赖与资源水位。",
      "Check service logs, error codes, downstream dependencies and capacity."
    );
  }

  return pick(
    "监控策略触发的异常告警",
    "Monitoring alert triggered",
    "请结合触发条件、影响对象和业务日志评估影响范围。",
    "Assess the impact using the trigger condition and affected objects.",
    "检查告警关键信息、相关服务日志和监控指标。",
    "Check key alert fields, service logs and metrics."
  );
}

function extractRawField(alert: AlertLike, pattern: RegExp): string {
  const desc = typeof alert.description === "string" ? alert.description : "";
  const msg = typeof alert.message === "string" ? alert.message : "";
  for (const text of [desc, msg]) {
    const m = text.match(pattern);
    if (m?.[1]) return cleanValue(m[1]);
  }
  return "";
}

export function getAlertKeyReason(alert: AlertLike, locale: Locale = "zh-CN"): string {
  const zh = isZh(locale);
  const errMsg =
    getField(alert, "err_msg") ||
    extractRawField(alert, /err_msg[=:]\s*([^,|\]\n]+)/i) ||
    extractRawField(alert, /错误原文\(err_msg\)[:：]\s*([^\n]+)/i);
  const errCode = getField(alert, "err_code") || extractRawField(alert, /err_code[=:]\s*([^,|\]\s]+)/i);
  const trigger = getField(alert, "trigger") || getField(alert, "raw_trigger");
  const parts: string[] = [];
  if (errMsg) parts.push(zh ? `错误信息：${errMsg}` : `error: ${errMsg}`);
  if (errCode) parts.push(zh ? `错误码：${errCode}` : `code: ${errCode}`);
  if (trigger) parts.push(zh ? `触发规则：${humanizeTrigger(trigger, locale)}` : `trigger: ${humanizeTrigger(trigger, locale)}`);
  if (parts.length) return parts.join("；");
  if (typeof alert.description === "string" && alert.description.trim()) {
    let firstLine = alert.description.trim().split("\n")[0].trim();
    firstLine = firstLine
      .replace(/^\*\*告警说明\*\*[：:]\s*/, "")
      .replace(/\*\*/g, "")
      .trim();
    if (firstLine && !/^(地域|触发原文|Trigger)/i.test(firstLine)) return firstLine;
  }
  return "";
}

export function getAlertContextFields(
  alert: AlertLike,
  locale: Locale = "zh-CN"
): Array<{ label: string; value: string }> {
  const zh = isZh(locale);
  const rows: Array<{ label: string; value: string }> = [];
  const push = (label: string, value: string) => {
    if (value) rows.push({ label, value });
  };

  const regionCn = alertRegionLabel(alert, locale) || cleanValue(alert.region_cn) || (getField(alert, "region") ? regionLabel(getField(alert, "region"), locale) : "");
  if (regionCn) {
    push(zh ? "地域" : "Region", regionCn);
  }
  push(zh ? "告警等级" : "Tier", localizeSeverity(getField(alert, "tier") || String(alert.severity ?? ""), locale));
  push(zh ? "所属模块" : "Module", mapModule(getField(alert, "module"), locale));
  push(zh ? "业务线" : "Business", mapBusiness(getField(alert, "business"), locale));
  push(zh ? "所属服务" : "Service", mapModule(getField(alert, "service"), locale));
  push("AppId", extractExplicitAppIds(alert, locale));
  push(zh ? "值班组" : "On-call group", getField(alert, "oncall_group"));
  push(zh ? "运维分类" : "SOP category", mapSopCategory(getField(alert, "sop_category"), locale));
  push(zh ? "SLA 等级" : "SLA tier", mapSlaTier(getField(alert, "biz_sla_tier"), locale));
  push(zh ? "环境" : "Environment", mapEnvironment(getField(alert, "environment"), locale));
  push(zh ? "日志主题" : "Topic", getField(alert, "topic_name"));

  const seen = new Set<string>();
  const appendOnce = (key: string, label: string) => {
    if (seen.has(key)) return;
    const value = getField(alert, key);
    if (value) {
      seen.add(key);
      push(zh ? label : localizeFieldName(key, "en"), value);
    }
  };
  appendOnce("sandbox_id", "沙箱 ID");
  appendOnce("checkpoint_id", "Checkpoint");
  appendOnce("local_ip", "节点 IP");
  appendOnce("host_ip", "节点 IP");
  appendOnce("host", "母机");
  appendOnce("err_code", "错误码");
  appendOnce("err_msg", "错误信息");
  appendOnce("fail_cnt", "失败次数");
  appendOnce("trigger_count", "触发次数");
  appendOnce("duration_min", "持续分钟");
  appendOnce("cubelet_version", "Cubelet 版本");
  appendOnce("CalleeCluster", "被调集群");
  appendOnce("callee_cluster", "被调集群");
  appendOnce("alarm_id", "CLS 策略 ID");
  appendOnce("topic_id", "日志主题 ID");

  return rows;
}

export function buildAlertSummary(alert: AlertLike, locale: Locale = "zh-CN"): string {
  const explanation = getAlertExplanation(alert, locale);
  const reason = getAlertKeyReason(alert, locale);
  if (!reason) return explanation.what;
  if (reason.includes(explanation.what) || explanation.what.includes(reason)) {
    return explanation.what;
  }
  return isZh(locale)
    ? `${explanation.what}；${reason}`
    : `${explanation.what}; ${reason}`;
}

function isRawCLSDescription(description: string): boolean {
  return (
    /^(地域|Region)[:：]/i.test(description.trim()) ||
    /触发原文\(trigger\)/i.test(description) ||
    /\| Topic:|\| topic=/.test(description)
  );
}

export function buildAlertDescriptionMarkdown(
  alert: AlertLike,
  locale: Locale = "zh-CN"
): string {
  const zh = isZh(locale);
  const raw = typeof alert.description === "string" ? alert.description.trim() : "";
  if (raw && /^\*\*告警说明\*\*/m.test(raw)) {
    return raw
      .replace(/^\s*-\s*业务线[：:]\s*共享底座\s*$/gm, "")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }
  const customDescription = raw && !isRawCLSDescription(raw) ? raw : "";

  const explanation = getAlertExplanation(alert, locale);
  const context = getAlertContextFields(alert, locale);
  const reason = getAlertKeyReason(alert, locale);
  const lines: string[] = [];
  if (customDescription) {
    lines.push(customDescription);
    lines.push("");
  }
  lines.push(zh ? `**告警说明**：${explanation.what}` : `**Alert**: ${explanation.what}`);
  lines.push("");
  if (context.length) {
    lines.push(zh ? "**关键信息**" : "**Key information**");
    for (const row of context) {
      lines.push(`- ${row.label}：${row.value}`);
    }
  }
  if (reason) {
    if (!context.length) lines.push(zh ? "**关键信息**" : "**Key information**");
    lines.push(`- ${zh ? "触发/错误摘要" : "Trigger/error"}：${reason}`);
  }
  lines.push("");
  lines.push(zh ? `**可能影响**：${explanation.impact}` : `**Impact**: ${explanation.impact}`);
  lines.push("");
  lines.push(zh ? `**排查建议**：${explanation.suggestion}` : `**Suggested action**: ${explanation.suggestion}`);
  return lines.join("\n");
}

export function formatAlertMessage(alert: AlertLike, locale: Locale = "zh-CN"): string {
  const raw = typeof alert.message === "string" ? alert.message.trim() : "";
  if (!raw) return buildAlertSummary(alert, locale);
  if (!isZh(locale)) return raw;

  const segments = raw.split("|").map((s) => s.trim());
  const head = segments.shift() ?? "";
  let headText = head
    .replace(/^\[([^\]]+)\]\[([^\]]+)\]\s*/, (_m, r: string, t: string) => `[${regionLabel(r, locale)}][${localizeSeverity(t, locale)}] `)
    .replace(/^(.*?)(?:\s{2,}|$)/, (m) => m);
  // Localize the alert name at the start of the head segment while retaining brackets.
  headText = headText.replace(/^(\[[^\]]+\]\[[^\]]+\]\s*)(.+)$/, (_m, prefix: string, name: string) => `${prefix}${localizeAlertName(name, locale)}`);

  const keyMap: Record<string, string> = {
    topic: "日志主题",
    duration: "持续时间",
    err_code: "错误码",
    fail_cnt: "失败次数",
    err_msg: "错误信息",
    trigger: "触发规则",
    group: "分组信息",
    app_id: "AppId",
    sandbox_id: "沙箱 ID",
    checkpoint_id: "Checkpoint",
    local_ip: "节点 IP",
  };
  const tail: string[] = [];
  for (const seg of segments) {
    const eq = seg.indexOf("=");
    if (eq === -1) {
      tail.push(seg);
      continue;
    }
    const key = seg.slice(0, eq).trim();
    let value = seg.slice(eq + 1).trim();
    if (key === "duration") {
      value = value.replace(/^(\d+)m$/i, "$1 分钟");
    } else if (key === "trigger") {
      value = humanizeTrigger(value, locale);
    } else if (key === "group") {
      value = value
        .split(",")
        .map((pair) => {
          const i = pair.indexOf("=");
          if (i === -1) return pair;
          const k = pair.slice(0, i).trim();
          const v = pair.slice(i + 1).trim();
          return `${localizeFieldName(k, locale)}=${v}`;
        })
        .join("，");
    }
    tail.push(`${keyMap[key] ?? localizeFieldName(key, locale)}=${value}`);
  }
  return tail.length ? `${headText}；${tail.join("；")}` : headText;
}

function replaceOutsideCode(text: string, fn: (chunk: string) => string): string {
  const parts = text.split(/(`[^`]*`)/g);
  return parts.map((part, idx) => (idx % 2 === 1 ? part : fn(part))).join("");
}

export function localizeAuditEvent(
  entry: { action?: string; description?: string },
  locale: Locale = "zh-CN"
): { action: string; description: string } {
  const action = (entry.action ?? "").trim();
  const description = (entry.description ?? "").trim();
  if (!isZh(locale)) {
    return { action, description };
  }

  const key = action.toLowerCase();
  const ruleMatch = description.match(/rule `([^`]+)`/i);
  const statusMatch = description.match(/status (\w+)/i);
  const changedMatch = description.match(/changed to (.+?) by (.+)/i);
  let actionZh = action;
  let descZh = description;

  switch (key) {
    case "alert was triggered":
      actionZh = "告警触发";
      descZh = statusMatch
        ? `数据源上报告警，状态：${localizeStatus(statusMatch[1], locale)}`
        : "数据源上报告警";
      break;
    case "alert acknowledged":
      actionZh = "告警已确认";
      break;
    case "alert automatically resolved":
      actionZh = "告警自动恢复";
      descZh = statusMatch
        ? `数据源上报恢复，状态：${localizeStatus(statusMatch[1], locale)}`
        : "数据源上报恢复";
      break;
    case "alert automatically resolved by api":
      actionZh = "接口自动恢复告警";
      break;
    case "alert manually resolved":
      actionZh = "手动标记恢复";
      break;
    case "alert status manually changed":
      actionZh = "手动修改告警状态";
      descZh = changedMatch
        ? `状态由 ${changedMatch[2]} 修改为 ${localizeStatus(changedMatch[1], locale)}`
        : "手动修改了告警状态";
      break;
    case "alert status changed by api":
      actionZh = "接口修改告警状态";
      break;
    case "alert status undone":
      actionZh = "撤销告警状态修改";
      break;
    case "alert enriched by workflow":
      actionZh = "工作流补全";
      break;
    case "alert enriched by mapping rule":
      actionZh = "字段映射补全";
      descZh = ruleMatch ? `通过字段映射规则「${ruleMatch[1]}」补充了上下文信息` : "通过字段映射规则补充了上下文信息";
      break;
    case "alert enriched by extraction rule":
      actionZh = "属性提取";
      descZh = ruleMatch ? `通过属性提取规则「${ruleMatch[1]}」提取了字段` : "通过属性提取规则提取了字段";
      break;
    case "alert was deduplicated":
      actionZh = "告警去重";
      descZh = "与同指纹告警合并，已更新最近发生时间";
      break;
    case "alert was assigned with ticket":
      actionZh = "关联工单";
      break;
    case "alert was unassigned from ticket":
      actionZh = "解除工单关联";
      break;
    case "alert ticket was updated":
      actionZh = "工单已更新";
      break;
    case "alert enrichments disposed":
      actionZh = "清理告警富化";
      descZh = "已清理不再需要的告警富化字段";
      break;
    case "alert deleted":
      actionZh = "删除告警";
      break;
    case "alert enriched":
      actionZh = "告警补全";
      if (/knot_status/i.test(description)) {
        descZh = /'knot_status':\s*'failed'|"knot_status":\s*"failed"/i.test(description)
          ? "智能体根因定位失败，详情见告警说明"
          : "智能体已完成根因定位，结论已写入告警说明";
      } else if (/lastReceived enriched on deduplication/i.test(description)) {
        descZh = "去重时更新了最近接收时间";
      } else {
        descZh = replaceOutsideCode(description, (chunk) =>
          chunk
            .replace(/'knot_status'/g, "智能体状态")
            .replace(/'knot_profile'/g, "分析档位")
            .replace(/'lastReceived'/g, "最近接收时间")
        );
        if (descZh.length > 240) descZh = `${descZh.slice(0, 236)}...`;
      }
      break;
    case "alert un-enriched":
      actionZh = "移除告警富化";
      break;
    case "a comment was added to the alert":
      if (description.includes("AI 诊断评论")) {
        actionZh = "评论 AI 诊断";
        descZh = description.replace(/^AI 诊断评论[：:]\s*/, "");
      } else {
        actionZh = "添加告警备注";
      }
      break;
    case "a comment was removed from the alert":
      actionZh = "删除告警备注";
      break;
    case "alert is in maintenance window":
      actionZh = "告警处于维护窗口";
      break;
    case "alert has been removed from maintenance window":
      actionZh = "告警已移出维护窗口";
      break;
    case "alert dismissal expired":
      actionZh = "忽略状态已过期";
      break;
    case "incident enriched":
      actionZh = "故障事件补全";
      break;
    case "incident status changed":
      actionZh = "故障事件状态变更";
      break;
    case "incident assigned":
      actionZh = "故障事件已指派";
      descZh = description.replace(/Incident self-assigned to (.+)/i, "故障事件已指派给 $1");
      break;
    case "incident un-enriched":
      actionZh = "移除故障事件富化";
      break;
    case "a comment was added to the incident":
      actionZh = "添加事件备注";
      break;
  }

  // Translate any remaining well-known English status words in the description.
  if (descZh) {
    descZh = replaceOutsideCode(descZh, (chunk) =>
      chunk
        .replace(/\bstatus firing\b/gi, "状态：告警中")
        .replace(/\bstatus resolved\b/gi, "状态：已恢复")
        .replace(/\bstatus acknowledged\b/gi, "状态：已确认")
        .replace(/\bwith status firing\b/gi, "状态：告警中")
        .replace(/\bwith status resolved\b/gi, "状态：已恢复")
        .replace(/Alert recieved from provider/gi, "数据源上报")
        .replace(/Alert received from provider/gi, "数据源上报")
    );
  }

  return { action: actionZh, description: descZh };
}


export function getAlertTimestampForTimeline(alert: AlertLike | null | undefined): string {
  if (!alert) return "";
  return String(
    alert.ai_diagnosis_time ??
      alert.knot_triage_time ??
      alert.knot_updated_at ??
      alert.lastReceived ??
      ""
  ).trim();
}
