import { useQuery } from "@tanstack/react-query";
import { useSessionContext } from "@/core/session";
import { communityContentModerationService } from "../CommunityContentModerationService";

export function useCommunityModerationStats() {
  const { user } = useSessionContext();
  // Estatísticas da fila são estado da conta moderadora: sem amarrar a chave
  // ao usuário, o cache servia os contadores da conta anterior à próxima
  // conta na mesma sessão SPA (inclusive durante a checagem do guard).
  const userId = user?.id?.trim() ? user.id : null;

  return useQuery({
    queryKey: ["moderation-stats", userId],
    queryFn: () => {
      if (!userId) throw new Error("Sessão necessária para moderar.");
      return communityContentModerationService.getStats();
    },
    enabled: !!userId,
    staleTime: 30 * 1000,
    refetchInterval: 60 * 1000,
  });
}
