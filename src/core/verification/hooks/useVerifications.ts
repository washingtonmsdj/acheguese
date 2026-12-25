import { extractErrorMessage } from "@/shared/utils/friendlyError";
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { toast } from "sonner";
import { VerificationAdminService } from "@/core/verification/services/VerificationAdminService";
import { logger } from "@/shared/utils/logger";
import {
  nextAdminVerificationsOffset,
  resolveAdminVerificationsSectionState,
} from "@/core/verification/adminVerificationsState";
import type { VerificationStatus } from "@/core/verification/types";

export const ADMIN_VERIFICATIONS_PAGE_SIZE = 100;

const QUERY_ROOT = ["profile-verifications"] as const;
const queryKey = (status: string) => [...QUERY_ROOT, status] as const;


function useVerificationSection(status: VerificationStatus) {
  const query = useInfiniteQuery({
    queryKey: queryKey(status),
    queryFn: ({ pageParam }) =>
      VerificationAdminService.list(status, {
        limit: ADMIN_VERIFICATIONS_PAGE_SIZE,
        offset: pageParam,
      }),
    initialPageParam: 0,
    getNextPageParam: (lastPage, allPages) =>
      nextAdminVerificationsOffset({
        loadedCount: allPages.reduce((sum, page) => sum + page.items.length, 0),
        total: lastPage.total,
      }),
  });
  const items = query.data?.pages.flatMap((page) => page.items) ?? [];
  const total = query.data?.pages[query.data.pages.length - 1]?.total;
  return {
    items,
    total,
    state: resolveAdminVerificationsSectionState({
      isLoading: query.isLoading,
      isError: query.isError,
      hasData: query.data !== undefined,
      itemCount: items.length,
    }),
    hasNextPage: query.hasNextPage,
    isFetchingNextPage: query.isFetchingNextPage,
    fetchNextPage: query.fetchNextPage,
    refetch: query.refetch,
  };
}

const RELATED_QUERY_KEYS = [
  ["resident-verification"],
  ["profile-hub"],
  ["profile"],
  ["profiles"],
  ["user-territory-resolved"],
] as const;

export function useVerifications() {
  const queryClient = useQueryClient();
  const invalidateVerificationReads = async () => {
    await queryClient.invalidateQueries({ queryKey: QUERY_ROOT });
    RELATED_QUERY_KEYS.forEach((key) => {
      void queryClient.invalidateQueries({ queryKey: key });
    });
  };

  const pendingSection = useVerificationSection("pending");
  const approvedSection = useVerificationSection("approved");
  const rejectedSection = useVerificationSection("rejected");
  const revokedSection = useVerificationSection("revoked");
  const statsQuery = useQuery({
    queryKey: queryKey("stats"),
    queryFn: () => VerificationAdminService.getStats(),
  });
  const stats = statsQuery.data;

  const approveMutation = useMutation({
    mutationFn: (verificationId: string) =>
      VerificationAdminService.review(verificationId, "approve"),
    onSuccess: async () => {
      await invalidateVerificationReads();
      toast.success("Verificacao aprovada com sucesso");
    },
    onError: (error) => {
      toast.error("Erro ao aprovar verificacao");
      logger.error(extractErrorMessage(error));
    },
  });

  const rejectMutation = useMutation({
    mutationFn: ({
      verificationId,
      reason,
    }: {
      verificationId: string;
      reason: string;
    }) => VerificationAdminService.review(verificationId, "reject", reason),
    onSuccess: async () => {
      await invalidateVerificationReads();
      toast.success("Verificacao rejeitada");
    },
    onError: (error) => {
      toast.error("Erro ao rejeitar verificacao");
      logger.error(extractErrorMessage(error));
    },
  });

  const revokeMutation = useMutation({
    mutationFn: ({
      verificationId,
      reason,
    }: {
      verificationId: string;
      reason: string;
    }) => VerificationAdminService.review(verificationId, "revoke", reason),
    onSuccess: async () => {
      await invalidateVerificationReads();
      toast.success("Verificacao revogada");
    },
    onError: (error) => {
      toast.error("Erro ao revogar verificacao");
      logger.error(extractErrorMessage(error));
    },
  });

  return {
    sections: {
      pending: pendingSection,
      approved: approvedSection,
      rejected: rejectedSection,
      revoked: revokedSection,
    },
    pending: pendingSection.items,
    approved: approvedSection.items,
    rejected: rejectedSection.items,
    revoked: revokedSection.items,
    stats,
    statsState: resolveAdminVerificationsSectionState({
      isLoading: statsQuery.isLoading,
      isError: statsQuery.isError,
      hasData: stats !== undefined,
      itemCount: stats ? 1 : 0,
    }),
    refetchStats: statsQuery.refetch,
    loadingPending: pendingSection.state === "loading",
    loadingApproved: approvedSection.state === "loading",
    loadingRejected: rejectedSection.state === "loading",
    loadingRevoked: revokedSection.state === "loading",
    isApproving: approveMutation.isPending,
    isRejecting: rejectMutation.isPending,
    isRevoking: revokeMutation.isPending,
    approve: approveMutation.mutate,
    reject: rejectMutation.mutate,
    revoke: revokeMutation.mutate,
  };
}
