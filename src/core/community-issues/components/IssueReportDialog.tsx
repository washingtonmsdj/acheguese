import {
  ReportReasonDialog,
  reportReasonOptionsFromLabels,
} from "@/core/moderation";

import { ISSUE_REPORT_REASON_LABELS } from "../config/issueConfig";
import type { IssueReportReason } from "../domain/types";
import { useIssueReport } from "../hooks/useIssueReport";

interface IssueReportDialogProps {
  issueId: string;
  open: boolean;
  onClose: () => void;
}

const ISSUE_REPORT_REASON_OPTIONS = reportReasonOptionsFromLabels(
  ISSUE_REPORT_REASON_LABELS,
);

export function IssueReportDialog({
  issueId,
  open,
  onClose,
}: IssueReportDialogProps) {
  const { mutateAsync: report } = useIssueReport();

  return (
    <ReportReasonDialog<IssueReportReason>
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
      contentLabel="problema urbano"
      reasonOptions={ISSUE_REPORT_REASON_OPTIONS}
      allowDetails={false}
      onSubmit={async (reason) => {
        const accepted = await report({ issue_id: issueId, reason });
        if (accepted === false) throw new Error("Denuncia nao aceita.");
      }}
    />
  );
}
