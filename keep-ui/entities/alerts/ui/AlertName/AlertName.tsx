import React from "react";
import { AlertDto } from "@/entities/alerts/model";
import { clsx } from "clsx";
import { useAlertRowStyle } from "@/entities/alerts/model/useAlertRowStyle";
import { useI18n, localizeAlertName, buildAlertSummary } from "@/shared/lib/i18n";

interface Props {
  alert: AlertDto;
  className?: string;
  expanded?: boolean;
}

export function AlertName({ alert, className, expanded }: Props) {
  const [rowStyle] = useAlertRowStyle();
  const { locale } = useI18n();
  const displayName = localizeAlertName(alert.name, locale);
  const title = displayName === alert.name ? alert.name : `${displayName}（原名：${alert.name}）`;
  const isCompact = rowStyle === "default";

  return (
    <div
      className={clsx(
        "flex items-center justify-between",
        // Strictly constrain the width with a fixed value
        expanded ? "max-w-[180px] overflow-hidden" : "",
        className
      )}
    >
      <div
        className={clsx(
          "min-w-0",
          expanded
            ? "whitespace-pre-wrap break-words overflow-hidden max-w-[180px]"
            : "w-full"
        )}
      >
        <div
          className={clsx(
            expanded
              ? "whitespace-pre-wrap break-words overflow-hidden max-w-[180px]"
              : isCompact
                ? "truncate whitespace-nowrap"
                : "line-clamp-3 whitespace-pre-wrap"
          )}
          title={expanded ? undefined : title}
        >
          {displayName}
        </div>
        {!expanded && (
          <div className="mt-1 text-[11px] font-normal leading-4 text-gray-500 whitespace-normal break-words line-clamp-3 lg:hidden">
            {buildAlertSummary(alert as any, locale)}
          </div>
        )}
      </div>
    </div>
  );
}
