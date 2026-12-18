import { useQuery } from "@tanstack/react-query";
import { FavoriteGroup } from "@/shared/types/community";
import { useSessionContext } from "@/core/session";
import { CommunityGroupsService } from "@/core/community-groups/services/CommunityGroupsService";
import { sanitizePostCount } from "@/shared/utils/postCounts";

interface CommunityGroupListItem {
  id: string;
  name?: string | null;
  members_count?: number | null;
  avatar_url?: string | null;
}

/**
 * Grupos dos quais o perfil ativo e membro.
 *
 * Contrato erro != vazio (onda 285B): falha de leitura do
 * getGroupsPage propaga para o react-query — quem consome renderiza
 * `isError` + retry via `refetch`, nunca lista vazia. `data: []` so
 * significa "membro de nenhum grupo". Sessao incompleta (sem userId)
 * mantem a query desabilitada em vez de fingir sucesso vazio.
 */
export function useFavoriteGroups() {
  const { user, activeProfile } = useSessionContext();

  return useQuery({
    queryKey: ["favorite-groups", activeProfile?.id],
    queryFn: async (): Promise<FavoriteGroup[]> => {
      if (!activeProfile?.userId) {
        throw new Error("Perfil ativo incompleto ao listar grupos favoritos");
      }

      const page = await CommunityGroupsService.getGroupsPage({
        limit: 50,
        onlyMemberGroups: true,
        sortBy: "populares",
      });
      const byMembership = page.items as unknown as CommunityGroupListItem[];

      return byMembership.map((group) => ({
        id: group.id,
        name: group.name || "Grupo",
        members: String(sanitizePostCount(group.members_count)),
        icon: group.avatar_url || "??",
      }));
    },
    enabled: !!user && !!activeProfile?.id && !!activeProfile?.userId,
    staleTime: 5 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
  });
}
