import { Fragment } from "react";
import { Dialog, Transition } from "@headlessui/react";
import { AlertDto } from "@/entities/alerts/model";
import { Button, Title, Divider } from "@tremor/react";
import { IoMdClose } from "react-icons/io";
import { AlertTimeline } from "./alert-timeline";
import { AiDiagnosisField, RawLogsField } from "./alert-insight-fields";
import { useAlerts } from "@/entities/alerts/model/useAlerts";
import { TopologyMap } from "@/app/(keep)/topology/ui/map";
import { TopologySearchProvider } from "@/app/(keep)/topology/TopologySearchContext";
import {
  FieldHeader,
  SeverityLabel,
  UISeverity,
  showErrorToast,
  showSuccessToast,
} from "@/shared/ui";
import { Link } from "@/components/ui";
import { useProviders } from "@/utils/hooks/useProviders";
// feature not supposed to import other features, TODO: move alert-menu to entities or shared
import { AlertMenu } from "@/features/alerts/alert-menu";
import { useI18n, getAlertContextFields, localizeAlertName, localizeSeverity } from "@/shared/lib/i18n";
import { useConfig } from "@/utils/hooks/useConfig";
import { DOCS_CLIPBOARD_COPY_ERROR_PATH } from "@/shared/constants";
import CollapsibleIncidentsList from "./alert-sidebar-incidents";
import {
  alertSidebarFieldsConfig,
  getEnabledFields,
  getCustomFields,
  renderCustomField,
  AlertSidebarFieldName,
} from "../lib/alertSidebarFields";

type AlertSidebarProps = {
  isOpen: boolean;
  toggle: VoidFunction;
  alert: AlertDto | null;
  setRunWorkflowModalAlert?: (alert: AlertDto) => void;
  setDismissModalAlert?: (alert: AlertDto[] | null) => void;
  setChangeStatusAlert?: (alert: AlertDto) => void;
  setIsIncidentSelectorOpen: (open: boolean) => void;
};

export const AlertSidebar = ({
  isOpen,
  toggle,
  alert,
  setRunWorkflowModalAlert,
  setDismissModalAlert,
  setChangeStatusAlert,
  setIsIncidentSelectorOpen,
}: AlertSidebarProps) => {
  const { t, locale } = useI18n();
  const { useAlertAudit } = useAlerts();
  const {
    data: auditData,
    isLoading,
    mutate,
  } = useAlertAudit(alert?.fingerprint ?? "");

  const { data: providers } = useProviders();
  const providerName =
    providers?.installed_providers.find((p) => p.id === alert?.providerId)
      ?.display_name || alert?.providerId;

  const { data: config } = useConfig();

  const handleRefresh = async () => {
    console.log("Refresh button clicked");
    await mutate();
  };

  const handleCopyFingerprint = async (alertFingerprint: string) => {
    if (!alertFingerprint) {
      showErrorToast(new Error(t("alerts.sidebar.noFingerprint")));
      return;
    }
    try {
      await navigator.clipboard.writeText(alertFingerprint);
      showSuccessToast(t("alerts.sidebar.fingerprintCopied"));
    } catch (err) {
      showErrorToast(
        err,
        <p>
          {t("alerts.sidebar.copyFailed")}{" "}
          <Link
            target="_blank"
            href={`${config?.KEEP_DOCS_URL}${DOCS_CLIPBOARD_COPY_ERROR_PATH}`}
          >
            Learn more
          </Link>
        </p>
      );
    }
  };

  const handleCopyUrl = async (alertUrl: string | undefined) => {
    if (!alertUrl) {
      showErrorToast(new Error(t("alerts.sidebar.noUrl")));
      return;
    }
    try {
      await navigator.clipboard.writeText(alertUrl);
      showSuccessToast(t("alerts.sidebar.urlCopied"));
    } catch (err) {
      showErrorToast(
        err,
        <p>
          {t("alerts.sidebar.copyFailed")}{" "}
        </p>
      );
    }
  };

  return (
    <Transition appear show={isOpen} as={Fragment}>
      <Dialog onClose={toggle}>
        <Transition.Child
          as={Fragment}
          enter="ease-out duration-300"
          enterFrom="opacity-0"
          enterTo="opacity-100"
          leave="ease-in duration-200"
          leaveFrom="opacity-100"
          leaveTo="opacity-0"
        >
          <div className="fixed inset-0 bg-black/30 z-20" aria-hidden="true" />
        </Transition.Child>
        <Transition.Child
          as={Fragment}
          enter="transition ease-in-out duration-300 transform"
          enterFrom="translate-x-full"
          enterTo="translate-x-0"
          leave="transition ease-in-out duration-300 transform"
          leaveFrom="translate-x-0"
          leaveTo="translate-x-full"
        >
          <Dialog.Panel className="fixed right-0 inset-y-0 w-full sm:w-[90vw] md:w-[70vw] lg:w-1/2 xl:w-[45vw] bg-white z-30 p-4 sm:p-6 overflow-y-auto overflow-x-hidden flex flex-col">
            <div className="flex justify-between mb-4">
              <div className="w-full">
                <Dialog.Title
                  className="text-xl font-bold flex flex-col gap-2 items-start"
                  as={Title}
                >
                  {alert?.severity && (
                    <SeverityLabel
                      severity={alert.severity as unknown as UISeverity}
                      label={localizeSeverity(alert.severity, locale)}
                    />
                  )}
                  {alert?.name ? localizeAlertName(alert.name, locale) : t("alerts.sidebar.alertDetails")}
                  {alert?.name &&
                    localizeAlertName(alert.name, locale) !== alert.name && (
                      <span className="text-xs font-normal text-gray-500">
                        {t("alerts.sidebar.originalName")}：{alert.name}
                      </span>
                    )}
                </Dialog.Title>
                <Divider className="mb-0" />
                {alert && (
                  <AlertMenu
                    alert={alert}
                    presetName="feed"
                    isInSidebar={true}
                    setRunWorkflowModalAlert={setRunWorkflowModalAlert}
                    setDismissModalAlert={setDismissModalAlert}
                    setChangeStatusAlert={setChangeStatusAlert}
                    setIsIncidentSelectorOpen={setIsIncidentSelectorOpen}
                    toggleSidebar={toggle}
                  />
                )}
              </div>
              <div>
                <Button onClick={toggle} variant="light">
                  <IoMdClose className="h-6 w-6 text-gray-500" />
                </Button>
              </div>
            </div>
            {alert && (
              <div className="space-y-4">
                {(() => {
                  const contextRows = getAlertContextFields(alert as any, locale);
                  if (!contextRows.length) return null;
                  return (
                    <div className="rounded border border-gray-200 p-3">
                      <FieldHeader>{t("alerts.sidebar.context")}</FieldHeader>
                      <dl className="grid grid-cols-1 gap-x-4 gap-y-1 text-sm sm:grid-cols-2">
                        {contextRows.map((row) => (
                          <div key={row.label} className="flex min-w-0 gap-1">
                            <dt className="shrink-0 text-gray-500">{row.label}：</dt>
                            <dd className="min-w-0 break-words text-gray-900">{row.value}</dd>
                          </div>
                        ))}
                      </dl>
                    </div>
                  );
                })()}
                <div className="space-y-2">
                  {alert.ai_diagnosis ||
                  alert.knot_diagnosis ||
                  alert.ai_diagnosis_status ||
                  alert.knot_status ||
                  alert.raw_logs ||
                  alert.raw_logs_status ||
                  alert.raw_logs_count ? (
                    <div className="space-y-4">
                      {alert.raw_logs || alert.raw_logs_status ? (
                        <RawLogsField alert={alert} />
                      ) : null}
                      {alert.ai_diagnosis ||
                      alert.knot_diagnosis ||
                      alert.ai_diagnosis_status ||
                      alert.knot_status ? (
                        <AiDiagnosisField
                          alert={alert}
                          onCommentSaved={handleRefresh}
                        />
                      ) : null}
                    </div>
                  ) : null}
                  {(() => {
                    const configuredFields = config?.ALERT_SIDEBAR_FIELDS || [];
                    const enabledFields = getEnabledFields(configuredFields);
                    const customFields = getCustomFields(configuredFields);
                    
                    const fieldRendererProps = {
                      alert,
                      providerName,
                      config,
                      handleCopyFingerprint,
                      handleCopyUrl,
                      onCommentSaved: handleRefresh,
                    };

                    const standardFields = enabledFields.map((fieldName) => {
                      const fieldConfig = alertSidebarFieldsConfig[fieldName];
                      
                      // Skip special fields that are rendered outside the loop
                      if (
                        fieldName === "incidents" ||
                        fieldName === "timeline" ||
                        fieldName === "relatedServices" ||
                        fieldName === "aiDiagnosis" ||
                        fieldName === "rawLogs"
                      ) {
                        return null;
                      }

                      if (fieldConfig.shouldRender(alert)) {
                        return (
                          <Fragment key={fieldName}>
                            {fieldConfig.render(fieldRendererProps)}
                          </Fragment>
                        );
                      }
                      return null;
                    });

                    // Render custom fields (using dot notation paths)
                    const customFieldElements = customFields.map((fieldPath) => {
                      const rendered = renderCustomField(alert, fieldPath);
                      return rendered ? (
                        <Fragment key={fieldPath}>{rendered}</Fragment>
                      ) : null;
                    });

                    return [...standardFields, ...customFieldElements];
                  })()}
                </div>
                {config?.ALERT_SIDEBAR_FIELDS?.includes("incidents") &&
                  alert.incident_dto && (
                    <div>
                      <FieldHeader>{t("alerts.sidebar.incidents")}</FieldHeader>
                      <CollapsibleIncidentsList
                        incidents={alert.incident_dto}
                      />
                    </div>
                  )}
                {config?.ALERT_SIDEBAR_FIELDS?.includes("timeline") && (
                  <AlertTimeline
                    key={auditData ? auditData.length : 1}
                    alert={alert}
                    auditData={auditData || []}
                    isLoading={isLoading}
                    onRefresh={handleRefresh}
                  />
                )}
                {config?.ALERT_SIDEBAR_FIELDS?.includes("relatedServices") && (
                  <>
                    <Title>{t("alerts.sidebar.relatedServices")}</Title>
                    <TopologySearchProvider>
                      <TopologyMap
                        providerIds={alert.providerId ? [alert.providerId] : []}
                        services={alert.service ? [alert.service] : []}
                      />
                    </TopologySearchProvider>
                  </>
                )}
              </div>
            )}
          </Dialog.Panel>
        </Transition.Child>
      </Dialog>
    </Transition>
  );
};
