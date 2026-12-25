import { useInfiniteQuery } from "@tanstack/react-query";
import { communityReportService } from "@/core/moderation/services/CommunityReportService";

interface UsePendingRecordOnlyReportsOptions {
  pageSize?: number;
}

export function usePendingRecordOnlyReports({
  pageSize = 10,
}: UsePendingRecordOnlyReportsOptions = {}) {
  const query = useInfiniteQuery({
    queryKey: ["pending-record-only-reports", pageSize],
    queryFn: async ({ pageParam = 0 }) => {
      const offset = Number(pageParam) || 0;
      const page = await communityReportService.listPendingRecordOnlyReports({
        offset,
        pageSize,
      });

      return {
        reports: page.items,
        nextPage: page.nextPage,
      };
    },
    getNextPageParam: (lastPage) => lastPage.nextPage,
    initialPageParam: 0,
  });

  const reports = query.data?.pages.flatMap((page) => page.reports) || [];

  return {
    reports,
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error,
    hasNextPage: query.hasNextPage,
    isFetchingNextPage: query.isFetchingNextPage,
    loadMore: query.fetchNextPage,
    refetch: query.refetch,
  };
}
