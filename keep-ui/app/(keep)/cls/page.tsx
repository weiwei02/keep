"use client";

import { Card, Title, Text } from "@tremor/react";
import { ClsLogQueryPanel } from "@/features/cls-log-query/ui/cls-log-query-panel";

export default function ClsPage() {
  return (
    <main className="flex flex-col gap-4 p-4">
      <div>
        <Title>CLS 日志查询</Title>
        <Text className="text-gray-500">
          Topic 名 + 可改语句；告警侧栏默认用 raw_logs_query，时间窗为报警前后各 30 分钟，并显示 1 分钟频率柱状图。
        </Text>
      </div>
      <Card>
        <ClsLogQueryPanel />
      </Card>
    </main>
  );
}
