import React from "react";
import { Text } from "@tremor/react";
import {
  RowStyle,
  useAlertRowStyle,
} from "@/entities/alerts/model/useAlertRowStyle";
import { useI18n } from "@/shared/lib/i18n";
interface RowStyleSelectionProps {
  onClose?: () => void;
}

export function RowStyleSelection({ onClose }: RowStyleSelectionProps) {
  const { t } = useI18n();
  const [rowStyle, setRowStyle] = useAlertRowStyle();

  const handleStyleChange = (style: RowStyle) => {
    setRowStyle(style);
    onClose?.();
  };

  return (
    <form className="flex flex-col h-full">
      <div className="flex-1 overflow-hidden flex flex-col">
        <span className="text-gray-400 text-sm mb-2">{t("alerts.tableSettings.setRowDensity")}</span>
        <div className="space-y-2">
          <button
            type="button"
            onClick={() => handleStyleChange("default")}
            className={`w-full text-left p-3 rounded ${
              rowStyle === "default"
                ? "bg-orange-100 text-orange-700"
                : "hover:bg-gray-100"
            }`}
          >
            <Text>{t("alerts.tableSettings.compact")}</Text>
            <Text className="text-sm text-gray-500">
              {t("alerts.tableSettings.compactDescription")}
            </Text>
          </button>
          <button
            type="button"
            onClick={() => handleStyleChange("relaxed")}
            className={`w-full text-left p-3 rounded ${
              rowStyle === "relaxed"
                ? "bg-orange-100 text-orange-700"
                : "hover:bg-gray-100"
            }`}
          >
            <Text>{t("alerts.tableSettings.relaxed")}</Text>
            <Text className="text-sm text-gray-500">
              {t("alerts.tableSettings.relaxedDescription")}
            </Text>
          </button>
        </div>
      </div>
    </form>
  );
}
