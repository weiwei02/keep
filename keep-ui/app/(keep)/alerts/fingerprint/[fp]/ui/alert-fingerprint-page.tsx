"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { useAlerts, AlertDto } from "@/entities/alerts/model";
import { AlertSidebar } from "@/features/alerts/alert-detail-sidebar";
import { KeepLoader } from "@/shared/ui";
import NotFound from "@/app/(keep)/not-found";
import { AlertDismissModal } from "@/features/alerts/dismiss-alert";
import { AlertChangeStatusModal } from "@/features/alerts/alert-change-status";
import { ManualRunWorkflowModal } from "@/features/workflows/manual-run-workflow";

interface AlertFingerprintPageProps {
  fingerprint: string;
}

export function AlertFingerprintPage({ fingerprint }: AlertFingerprintPageProps) {
  const router = useRouter();
  const { useAlertByFingerprint } = useAlerts();
  const { data: alert, error, isLoading } = useAlertByFingerprint(fingerprint);

  const [runWorkflowModalAlert, setRunWorkflowModalAlert] =
    useState<AlertDto | null>(null);
  const [dismissModalAlert, setDismissModalAlert] = useState<AlertDto[] | null>(
    null
  );
  const [changeStatusAlert, setChangeStatusAlert] = useState<AlertDto | null>(
    null
  );

  const closeToFeed = useCallback(() => {
    router.replace("/alerts/feed");
  }, [router]);

  if (isLoading) {
    return <KeepLoader loadingText="Loading alert..." />;
  }

  if (error || !alert) {
    return <NotFound />;
  }

  return (
    <>
      <div className="p-4 text-sm text-gray-500">
        <button type="button" className="underline" onClick={closeToFeed}>
          ← Back to alert feed
        </button>
      </div>
      <AlertSidebar
        isOpen={true}
        toggle={closeToFeed}
        alert={alert}
        setRunWorkflowModalAlert={setRunWorkflowModalAlert}
        setDismissModalAlert={setDismissModalAlert}
        setChangeStatusAlert={setChangeStatusAlert}
        setIsIncidentSelectorOpen={() => {}}
      />
      <ManualRunWorkflowModal
        alert={runWorkflowModalAlert}
        onClose={() => setRunWorkflowModalAlert(null)}
      />
      <AlertDismissModal
        alert={dismissModalAlert}
        preset="feed"
        handleClose={() => setDismissModalAlert(null)}
      />
      <AlertChangeStatusModal
        alert={changeStatusAlert}
        presetName="feed"
        handleClose={() => setChangeStatusAlert(null)}
      />
    </>
  );
}
