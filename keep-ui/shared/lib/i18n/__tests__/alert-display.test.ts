import {
  buildAlertDescriptionMarkdown,
  buildAlertSummary,
  formatAlertMessage,
  getAlertContextFields,
  getAlertTimestampForTimeline,
  getAlertExplanation,
  humanizeTrigger,
  localizeAlertName,
  localizeAuditEvent,
  localizeFacetName,
  localizeSeverity,
  localizeStatus,
  alertRegionLabel,
  isZiyanAlert,
} from "../alert-display";

const makeAlert = (overrides: Record<string, any> = {}) =>
  ({
    id: "a1",
    event_id: "e1",
    name: "母机I/O error-提醒 -广州",
    status: "firing",
    severity: "info",
    source: ["tencent-cls"],
    fingerprint: "fp-1",
    lastReceived: new Date("2026-12-21T10:00:00Z"),
    pushed: true,
    deleted: false,
    dismissed: false,
    enriched_fields: [],
    region: "ap-guangzhou",
    region_cn: "广州",
    tier: "P2",
    module: "host",
    business: "shared",
    topic_name: "cube-host-log",
    trigger: "$1.errorCounts > 1",
    description:
      "地域: ap-guangzhou | 级别: P2 | Topic: cube-host-log | 持续: 0m | 触发次数: 3\n\n触发原文(trigger):\n$1.errorCounts > 1",
    message:
      "[ap-guangzhou][P2] 母机I/O error-提醒 -广州 | topic=cube-host-log | duration=0m | trigger=$1.errorCounts > 1",
    labels: { region: "ap-guangzhou", topic_name: "cube-host-log", tier: "P2", module: "host" },
    ...overrides,
  }) as any;

describe("alert display helpers", () => {
  it("localizes severity, status and facet names", () => {
    expect(localizeSeverity("critical", "zh-CN")).toBe("致命");
    expect(localizeSeverity("4", "zh-CN")).toBe("高危");
    expect(localizeStatus("firing", "zh-CN")).toBe("告警中");
    expect(localizeStatus("resolved", "zh-CN")).toBe("已恢复");
    expect(localizeFacetName("Severity", "zh-CN")).toBe("级别");
    expect(localizeFacetName("Status", "zh-CN")).toBe("状态");
    expect(localizeSeverity("critical", "en")).toBe("Critical");
  });

  it("humanizes CLS trigger expressions", () => {
    expect(humanizeTrigger("$1.errorCounts > 1")).toBe("错误次数 > 1");
    expect(humanizeTrigger("$1.fail_cnt >= 1 [$1.app_id=125, $1.err_msg=context canceled]")).toBe("失败次数 ≥ 1");
    expect(humanizeTrigger("[$1.失败请求数] > 30 && [$1.请求成功率]<= 99 [$1.CalleeCluster=cubebox]")).toBe(
      "失败请求数 > 30 且 请求成功率 ≤ 99"
    );
    expect(humanizeTrigger("$1.FatalCounts >=5")).toBe("致命错误数 ≥ 5");
    expect(
      humanizeTrigger(
        "$1.fail_cnt >= 1 [$1.app_id=1257789591,$1.err_code=<nil>,$1.err_msg=context canceled,$1.fail_cnt=4]"
      )
    ).toBe("失败次数 ≥ 1");
  });

  it("localizes alert names without changing technical component names", () => {
    expect(localizeAlertName("母机I/O error-提醒 -广州")).toBe("母机I/O 错误 - 提醒 - 广州");
    expect(localizeAlertName("cubelet-tcbs创建或attach盘失败-北京")).toBe(
      "Cubelet - TCBS创建或挂载盘失败 - 北京"
    );
    expect(localizeAlertName("cubelet-恢复失败-提示(广州)")).toBe("Cubelet - 恢复失败 - 提示（广州）");
  });

  it("explains what the alert means for common families", () => {
    expect(getAlertExplanation(makeAlert(), "zh-CN").what).toContain("母机/宿主机资源或进程异常");
    expect(
      getAlertExplanation(makeAlert({ name: "cubelet-恢复失败-提示(广州)", severity: "info" }), "zh-CN").what
    ).toContain("沙箱恢复失败");
    expect(
      getAlertExplanation(makeAlert({ name: "cubelet-tcbs创建或attach盘失败-北京", severity: "high" }), "zh-CN").what
    ).toContain("TCBS 云盘创建、挂载或读写异常");
    expect(
      getAlertExplanation(makeAlert({ name: "网络探测失败", severity: "warning" }), "zh-CN").what
    ).toContain("网络探测");
  });

  it("builds readable Chinese description and summary for old raw alerts", () => {
    const alert = makeAlert();
    const summary = buildAlertSummary(alert, "zh-CN");
    expect(summary).toContain("母机/宿主机资源或进程异常");
    expect(summary).toContain("触发规则：错误次数 > 1");
    expect(summary).not.toContain("$1.");

    const md = buildAlertDescriptionMarkdown(alert, "zh-CN");
    for (const want of [
      "**告警说明**",
      "广州（ap-guangzhou）",
      "P2 提示",
      "日志主题：cube-host-log",
      "触发规则：错误次数 > 1",
      "**可能影响**",
      "**排查建议**",
    ]) {
      expect(md).toContain(want);
    }
    expect(md).not.toContain("触发原文(trigger)");
    expect(md).not.toContain("地域: ap-guangzhou");
  });

  it("cleans markdown in alert summaries without repeating the explanation", () => {
    const alert = makeAlert({
      name: "Cube集群容量预警 - 新加坡（运维）",
      description:
        "**告警说明**：控制面元数据、Redis、容量或实例对账异常（新加坡（ap-singapore），P2 提示）\n\n**关键信息**\n- 地域：新加坡",
    });
    const summary = buildAlertSummary(alert, "zh-CN");
    expect(summary).not.toContain("**");
    expect(summary).not.toContain("告警说明");
    expect(summary.split("控制面元数据").length - 1).toBe(1);
  });

  it("preserves custom non-CLS descriptions while adding readable context", () => {
    const alert = makeAlert({ name: "Disk usage high", description: "Disk usage on host-a is 95%", message: "95% used" });
    const md = buildAlertDescriptionMarkdown(alert, "zh-CN");
    expect(md).toContain("Disk usage on host-a is 95%");
    expect(md).toContain("**告警说明**");
    expect(md).toContain("广州（ap-guangzhou）");
  });

  it("formats legacy messages into readable Chinese", () => {
    const msg = formatAlertMessage(makeAlert(), "zh-CN");
    expect(msg).toContain("[广州（ap-guangzhou）][P2 提示]");
    expect(msg).toContain("母机I/O 错误 - 提醒 - 广州");
    expect(msg).toContain("日志主题=cube-host-log");
    expect(msg).toContain("触发规则=错误次数 > 1");
    expect(msg).not.toContain("trigger=");
    expect(msg).not.toContain("$1.");
  });

  it("shows product business, explicit AppId only, and hides derived owner_team/service_domain/shared business", () => {
    const rows = getAlertContextFields(
      makeAlert({
        business: "shared",
        owner_team: "cube-runtime",
        oncall_group: "cube-oncall",
        service_domain: "data-plane",
        raw_logs: [
          { raw: '{"AppId":1257789591,"LogContent":"err"}' },
          { app_id: "1251707795" },
        ],
      }),
      "zh-CN"
    );
    const map = Object.fromEntries(rows.map((r) => [r.label, r.value]));
    expect(map["地域"]).toContain("广州");
    expect(map["所属模块"]).toBe("母机");
    expect(map["值班组"]).toBe("cube-oncall");
    expect(map["归属团队"]).toBeUndefined();
    expect(map["服务域"]).toBeUndefined();
    expect(map["业务线"]).toBeUndefined();
    expect(map["AppId"]).toBeUndefined();
    expect(map["受影响 AppId"]).toBeUndefined();

    const appRows = getAlertContextFields(makeAlert({ app_id: "1257789591" }), "zh-CN");
    const appMap = Object.fromEntries(appRows.map((r) => [r.label, r.value]));
    expect(appMap["AppId"]).toBe("1257789591");

    const agsRows = getAlertContextFields(makeAlert({ business: "ags" }), "zh-CN");
    const agsMap = Object.fromEntries(agsRows.map((r) => [r.label, r.value]));
    expect(agsMap["业务线"]).toBe("AGS");
  });

  it("localizes timeline audit actions and descriptions", () => {
    expect(
      localizeAuditEvent(
        { action: "alert enriched by mapping rule", description: "Alert enriched with mapping from rule `cube-module-enrichment`" },
        "zh-CN"
      )
    ).toEqual({ action: "字段映射补全", description: "通过字段映射规则「cube-module-enrichment」补充了上下文信息" });

    expect(
      localizeAuditEvent(
        { action: "alert was triggered", description: "Alert recieved from provider with status firing" },
        "zh-CN"
      )
    ).toEqual({ action: "告警触发", description: "数据源上报告警，状态：告警中" });

    const enriched = localizeAuditEvent(
      { action: "alert enriched", description: "Alert enriched by admin - {'knot_status': 'ok', 'knot_profile': 'cubecat-fast'}" },
      "zh-CN"
    );
    expect(enriched.action).toBe("告警补全");
    expect(enriched.description).toContain("根因定位");

    expect(
      localizeAuditEvent(
        { action: "A comment was added to the alert", description: "AI 诊断评论：根因不是网络问题" },
        "zh-CN"
      )
    ).toEqual({ action: "评论 AI 诊断", description: "根因不是网络问题" });

    expect(
      localizeAuditEvent(
        { action: "A comment was added to the alert", description: "请关注这个告警" },
        "zh-CN"
      )
    ).toEqual({ action: "添加告警备注", description: "请关注这个告警" });
  });

  it("reads the AI diagnosis timestamp for timeline entries", () => {
    expect(
      getAlertTimestampForTimeline(
        makeAlert({
          ai_diagnosis_time: "2026-12-21T10:05:00Z",
          lastReceived: new Date("2026-12-21T10:00:00Z"),
        })
      )
    ).toBe("2026-12-21T10:05:00Z");
    expect(
      getAlertTimestampForTimeline(
        makeAlert({
          knot_triage_time: "2026-12-21T10:03:00Z",
          lastReceived: new Date("2026-12-21T10:00:00Z"),
        })
      )
    ).toBe("2026-12-21T10:03:00Z");
  });
});


describe("alertRegionLabel ziyuan", () => {
  it("marks Guangzhou ziyuan from name prefix", () => {
    expect(
      alertRegionLabel(
        { name: "[自研] cubelet-创建失败-广州", region: "ap-guangzhou", region_cn: "广州" },
        "zh-CN"
      )
    ).toContain("广州自研");
  });

  it("marks Shanghai ziyuan from zy topic", () => {
    expect(
      alertRegionLabel(
        { name: "cubelet-x", region: "ap-shanghai", topic_name: "cube-req-zy-log" },
        "zh-CN"
      )
    ).toContain("上海自研");
  });

  it("keeps public Guangzhou unchanged", () => {
    expect(
      alertRegionLabel(
        { name: "cubelet-创建失败-广州", region: "ap-guangzhou", topic_name: "cube-req-log" },
        "zh-CN"
      )
    ).toBe("广州（ap-guangzhou）");
  });

  it("detects ziyuan", () => {
    expect(isZiyanAlert({ name: "[自研] x" })).toBe(true);
    expect(isZiyanAlert({ topic_name: "cube-stat-zy-log" })).toBe(true);
    expect(isZiyanAlert({ name: "x", topic_name: "cube-req-log" })).toBe(false);
  });
});
