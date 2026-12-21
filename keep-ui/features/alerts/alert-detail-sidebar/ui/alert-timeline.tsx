import React, { useEffect, useState } from "react";
import { Subtitle, Button, Card, Title } from "@tremor/react";
import { Chrono } from "react-chrono";
import { ArrowPathIcon } from "@heroicons/react/24/outline";
import { AlertDto, AuditEvent } from "@/entities/alerts/model";
import { getInitials } from "@/components/navbar/UserAvatar";
import { DynamicImageProviderIcon } from "@/components/ui";
import { useI18n, localizeAuditEvent } from "@/shared/lib/i18n";

const formatTimestamp = (timestamp: Date | string, locale: string) => {
  const date = timestamp.toString().endsWith("Z")
    ? new Date(timestamp)
    : new Date(timestamp.toString() + "Z");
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

export const AlertTimeline: React.FC<AlertTimelineProps> = ({
  alert,
  auditData,
  isLoading,
  onRefresh,
}) => {
  const { t, locale } = useI18n();
  const [cardWidth, setCardWidth] = useState(360);

  useEffect(() => {
    const updateWidth = () => {
      if (typeof window === "undefined") return;
      setCardWidth(
        window.innerWidth < 640
          ? Math.max(160, window.innerWidth - 150)
          : 360
      );
    };
    updateWidth();
    window.addEventListener("resize", updateWidth);
    return () => window.removeEventListener("resize", updateWidth);
  }, []);

  // Default audit event if no audit data is available
  const defaultAuditEvent = alert
    ? [
        {
          user_id: "system",
          action: "Alert is triggered",
          description: "alert received from provider with status firing",
          timestamp: alert.lastReceived,
        },
      ]
    : [];

  const auditContent = (auditData?.length ? auditData : defaultAuditEvent).map(
    (entry) => ({
      ...entry,
      ...localizeAuditEvent(entry, locale),
    })
  );

  const content = auditContent.map((entry, index) => (
    <div
      key={index}
      className="flex items-start space-x-3 sm:space-x-4 ml-2 sm:ml-6 w-full min-w-0"
      style={{ width: "100%", maxWidth: `${cardWidth}px` }}
    >
      {entry.user_id.toLowerCase() === "system" ? (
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
            {getInitials(entry.user_id)}
          </span>
        </span>
      )}
      <div className="flex flex-col justify-center flex-grow min-w-0 overflow-hidden">
        <Subtitle className="text-sm text-orange-500 font-semibold whitespace-normal break-words">
          {entry.action}
        </Subtitle>
        <Subtitle className="text-xs whitespace-normal break-words text-gray-600">
          {entry.description}
        </Subtitle>
      </div>
    </div>
  ));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex justify-between items-center">
        <Title>{t("timeline.title")}</Title>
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
      <Card className="max-h-[500px] overflow-y-auto p-0">
        {isLoading ? (
          <div className="flex justify-center items-center h-full">
            <p>{t("timeline.loading")}</p>
          </div>
        ) : (
          <div className="flex-grow">
            <Chrono
              items={
                auditContent.map((entry) => ({
                  title: formatTimestamp(entry.timestamp, locale),
                })) || []
              }
              hideControls
              disableToolbar
              borderLessCards
              slideShow={false}
              mode="VERTICAL"
              theme={{
                primary: "orange",
                secondary: "rgb(255 247 237)",
                titleColor: "orange",
                titleColorActive: "orange",
              }}
              fontSizes={{
                title: ".75rem",
              }}
              cardWidth={cardWidth}
              cardHeight="auto"
              classNames={{
                card: "hidden",
                cardMedia: "hidden",
                cardSubTitle: "hidden",
                cardText: "hidden",
                cardTitle: "hidden",
                title: "mb-3",
                contentDetails: "w-full !m-0",
              }}
            >
              {content}
            </Chrono>
          </div>
        )}
      </Card>
    </div>
  );
};
