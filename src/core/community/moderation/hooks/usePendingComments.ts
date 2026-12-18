import { useInfiniteQuery } from "@tanstack/react-query";
import { useSessionContext } from "@/core/session";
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
  const { user } = useSessionContext();
  // Fila de moderação é estado da conta moderadora: sem amarrar a chave ao
  // usuário, o cache servia comentários denunciados da conta anterior à próxima
  // conta na mesma sessão SPA (inclusive durante a checagem do guard).
  const userId = user?.id?.trim() ? user.id : null;

  const query = useInfiniteQuery({
    queryKey: ["pending-comments", userId, filters, pageSize],
    queryFn: async ({ pageParam = 0 }) => {
      if (!userId) throw new Error("Sessão necessária para moderar.");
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
    enabled: !!userId,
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
