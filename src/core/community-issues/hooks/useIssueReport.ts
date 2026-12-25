/**
 * useIssueReport — Report de abuso de problema urbano
 */

import { useMutation } from "@tanstack/react-query";
import { communityIssueService } from "../services/CommunityIssueService";
import type { CreateIssueReportPayload } from "../domain/types";

export function useIssueReport() {
  return useMutation<boolean, Error, CreateIssueReportPayload>({
    mutationFn: (payload: CreateIssueReportPayload) =>
      communityIssueService.reportIssue(payload),
  });
}
