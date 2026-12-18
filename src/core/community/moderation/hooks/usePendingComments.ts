import { useInfiniteQuery } from "@tanstack/react-query";
import { communityContentModerationService } from "../CommunityContentModerationService";
import type { ModerationFilters } from "../types";

interface UsePendingCommentsOptions {
  filters?: ModerationFilters;
  pageSize?: number;
}

export function usePendingComments({
  filters = {},
  pageSize = 10,
}: UsePendingCommentsOptions = {}) {
  const query = useInfiniteQuery({
    queryKey: ["pending-comments", filters, pageSize],
    queryFn: async ({ pageParam = 0 }) => {
      const offset = Number(pageParam) || 0;
      const page = await communityContentModerationService.listPendingComments({
        filters,
        offset,
        pageSize,
      });

      return {
        comments: page.items,
        nextPage: page.nextPage,
        total: page.total,
        truncated: page.truncated,
      };
    },
    getNextPageParam: (lastPage) => lastPage.nextPage,
    initialPageParam: 0,
  });

  const comments = query.data?.pages.flatMap((page) => page.comments) || [];
  const pages = query.data?.pages ?? [];
  // Freshest exact total wins; null stays unknown instead of becoming 0.
  const total =
    [...pages].reverse().find((page) => page.total !== null)?.total ?? null;
  const truncated = pages.some((page) => page.truncated);

  return {
    comments,
    total,
    truncated,
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error,
    hasNextPage: query.hasNextPage,
    isFetchingNextPage: query.isFetchingNextPage,
    loadMore: query.fetchNextPage,
    refetch: query.refetch,
  };
}
