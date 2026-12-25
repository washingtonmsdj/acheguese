/**
 * useIssueSupport — Apoio (upvote) a um problema urbano
 */

import { useState, useEffect, useCallback } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useSessionContext } from "@/core/session";
import { communityIssueService } from "../services/CommunityIssueService";
import { issueSupportErrorMessage } from "./issueSupportErrors";
import { sanitizePostCount } from "@/shared/utils/postCounts";

export function useIssueSupport(issueId: string, initialSupportCount: number) {
  const { activeProfile } = useSessionContext();
  const queryClient = useQueryClient();
  const [isSupporting, setIsSupporting] = useState(false);
  // Erro ao ler o apoio ≠ "não apoia": estado desconhecido bloqueia o
  // toggle (clicar poderia remover um apoio existente) até retry.
  const [isSupportStateUnknown, setIsSupportStateUnknown] = useState(false);
  const [supportStateRetry, setSupportStateRetry] = useState(0);
  const [supportCount, setSupportCount] = useState(() =>
    sanitizePostCount(initialSupportCount),
  );

  useEffect(() => {
    setSupportCount(sanitizePostCount(initialSupportCount));
  }, [initialSupportCount]);

  useEffect(() => {
    if (!activeProfile?.id) {
      setIsSupporting(false);
      setIsSupportStateUnknown(false);
      return;
    }

    let isCurrent = true;
    communityIssueService
      .isSupporting(issueId, activeProfile.id)
      .then((supported) => {
        if (isCurrent) {
          setIsSupporting(supported);
          setIsSupportStateUnknown(false);
        }
      })
      .catch(() => {
        if (isCurrent) setIsSupportStateUnknown(true);
      });

    return () => {
      isCurrent = false;
    };
  }, [activeProfile?.id, issueId, supportStateRetry]);

  const retrySupportState = useCallback(() => {
    setSupportStateRetry((n) => n + 1);
  }, []);

  const toggleSupport = useMutation({
    mutationFn: () => communityIssueService.toggleIssueSupport(issueId),
    onSuccess: (result) => {
      setIsSupporting(result.supported);
      setIsSupportStateUnknown(false);
      setSupportCount(result.new_count);
      queryClient.invalidateQueries({ queryKey: ["community-issues"] });
    },
    // Recusa da RPC (residência, rate-limit, perfil) nunca é clique
    // morto: toast com o motivo; contador e isSupporting intactos.
    onError: (error) => {
      toast.error(issueSupportErrorMessage(error));
    },
  });

  return {
    canSupport: Boolean(activeProfile),
    error: toggleSupport.error,
    isSupporting,
    isSupportStateUnknown,
    retrySupportState,
    supportCount,
    toggleSupport: toggleSupport.mutate,
    isPending: toggleSupport.isPending,
  };
}
