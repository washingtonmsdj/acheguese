import { useState, useCallback, useEffect, useMemo, useRef } from "react";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CommunityGroupsService } from "@/core/community-groups/services/CommunityGroupsService";
import type { TerritoryFilter } from "@/core/location";
import { useSessionContext } from "@/core/session";
import { SocialGroupInteractionsService } from "@/core/social/services/SocialGroupInteractionsService";
import { DEFAULT_GROUP_RULES } from "@/shared/constants/groupTaxonomy";
import { getFriendlyErrorMessage } from "@/shared/utils/friendlyError";
import {
  friendlyGroupJoinError,
  resolveGroupJoinAction,
} from "@/shared/utils/groupJoinPolicy";
import { parseGroupRulesText } from "@/core/community-groups/groupCreateWriteGate";

export type GroupTab = "todos" | "meus";
export type GroupSort = "recentes" | "populares" | "relevancia";

export interface NewGroupData {
  name: string;
  description: string;
  category: string;
  is_private: boolean;
  location_id?: string;
  join_policy?: string;
  posting_policy?: string;
  member_visibility?: string;
  media_policy?: string;
  rules?: string;
}

interface Group {
  id: string;
  name: string;
  description: string;
  category: string;
  members_count?: number;
  created_at: string;
  is_member: boolean;
  is_private: boolean;
  location_id?: string | null;
  join_policy?: string | null;
}

interface UseGruposOptions {
  territoryFilter?: TerritoryFilter;
  defaultLocationId?: string;
}

const GROUPS_PAGE_SIZE = 20;

export function useGrupos(options: UseGruposOptions = {}) {
  const queryClient = useQueryClient();
  const { activeProfile } = useSessionContext();
  const { territoryFilter, defaultLocationId } = options;
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [tab, setTab] = useState<GroupTab>("todos");
  const [sortBy, setSortBy] = useState<GroupSort>("recentes");
  const [showCreate, setShowCreate] = useState(false);
  // Single-flight de entrada por grupo+perfil: ref síncrono barra o duplo
  // clique antes do re-render; estado expõe o pendente para a lista.
  const joiningKeysRef = useRef<Set<string>>(new Set());
  const [joiningKeys, setJoiningKeys] = useState<ReadonlySet<string>>(new Set());
  const activeProfileIdRef = useRef<string | null>(activeProfile?.id ?? null);
  activeProfileIdRef.current = activeProfile?.id ?? null;
  const joiningGroupIds = useMemo(() => {
    const profileId = activeProfile?.id;
    if (!profileId) return new Set<string>();
    const prefix = `${profileId}\u0000`;
    return new Set(
      [...joiningKeys]
        .filter((key) => key.startsWith(prefix))
        .map((key) => key.slice(prefix.length)),
    );
  }, [activeProfile?.id, joiningKeys]);
  const [creating, setCreating] = useState(false);
  const [newGroup, setNewGroup] = useState<NewGroupData>({
    name: "",
    description: "",
    category: "",
    is_private: false,
    location_id: defaultLocationId,
    join_policy: "open",
    posting_policy: "members",
    member_visibility: "members_count_public",
    media_policy: "manual_download",
    rules: DEFAULT_GROUP_RULES.join("\n"),
  });

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchQuery.trim()), 250);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  useEffect(() => {
    if (!defaultLocationId) return;
    setNewGroup((prev) => ({ ...prev, location_id: prev.location_id ?? defaultLocationId }));
  }, [defaultLocationId]);

  const {
    data,
    isLoading,
    isError,
    error,
    refetch,
    isFetchNextPageError,
    isFetchingNextPage,
    hasNextPage,
    fetchNextPage,
  } = useInfiniteQuery({
    queryKey: ["grupos", debouncedSearch, tab, sortBy, territoryFilter, activeProfile?.id],
    queryFn: async ({ pageParam }) => {
      if (tab === "meus" && !activeProfile) {
        return { items: [], totalCount: 0, hasMore: false, nextOffset: null };
      }

      return CommunityGroupsService.getGroupsPage({
        search: debouncedSearch || undefined,
        territoryFilter,
        offset: pageParam as number,
        limit: GROUPS_PAGE_SIZE,
        onlyMemberGroups: tab === "meus",
        sortBy,
      });
    },
    initialPageParam: 0,
    getNextPageParam: (lastPage) => lastPage.nextOffset ?? undefined,
    staleTime: 30_000,
  });

  const rawGroups = useMemo(
    () => ((data?.pages || []).flatMap((page) => page.items) || []) as unknown as Group[],
    [data?.pages],
  );
  const groups = rawGroups;
  const totalCount = data?.pages?.[0]?.totalCount ?? rawGroups.length;
  const hasMore = !!hasNextPage;

  const loadMore = useCallback(() => {
    if (!hasNextPage || isFetchingNextPage) return;
    fetchNextPage();
  }, [fetchNextPage, hasNextPage, isFetchingNextPage]);

  const updateNewGroup = useCallback((updates: Partial<NewGroupData>) => {
    setNewGroup((prev) => ({ ...prev, ...updates }));
  }, []);

  const handleCreate = useCallback(async () => {
    if (!newGroup.name) {
      toast.error("Nome obrigatorio");
      return;
    }

    const locationId = newGroup.location_id ?? defaultLocationId;
    if (!locationId) {
      toast.error("Bairro obrigatorio para criar grupo");
      return;
    }

    setCreating(true);
    try {
      await CommunityGroupsService.createGroup({
        ...newGroup,
        location_id: locationId,
        rules: parseGroupRulesText(newGroup.rules),
      });
      toast.success("Grupo criado!");
      setShowCreate(false);
      setNewGroup({
        name: "",
        description: "",
        category: "",
        is_private: false,
        location_id: defaultLocationId,
        join_policy: "open",
        posting_policy: "members",
        member_visibility: "members_count_public",
        media_policy: "manual_download",
        rules: DEFAULT_GROUP_RULES.join("\n"),
      });
      queryClient.invalidateQueries({ queryKey: ["grupos"] });
      queryClient.invalidateQueries({ queryKey: ["user-group-ids"] });
    } catch (err: unknown) {
      // Mensagem PT do portão de escrita chega ao usuário; erro cru do
      // banco vira texto acionável na barreira única (friendlyError).
      toast.error(getFriendlyErrorMessage(err, "Erro ao criar grupo"));
    } finally {
      setCreating(false);
    }
  }, [defaultLocationId, newGroup, queryClient]);

  const handleJoin = useCallback(async (groupId: string, joinPolicy?: string | null) => {
    if (!activeProfile) {
      toast.error("Faça login para entrar no grupo");
      return;
    }
    if (!groupId) return;

    // Aprovação/convite não têm entrada direta no servidor: não disparar
    // a escrita condenada nem prometer solicitação inexistente (328B).
    const joinAction = resolveGroupJoinAction(joinPolicy);
    if (!joinAction.canJoinDirectly) {
      toast.info(joinAction.blockedMessage);
      return;
    }

    const profileId = activeProfile.id;
    const key = `${profileId}\u0000${groupId}`;
    if (joiningKeysRef.current.has(key)) return;
    joiningKeysRef.current.add(key);
    setJoiningKeys(new Set(joiningKeysRef.current));

    try {
      const result = await SocialGroupInteractionsService.joinGroup(groupId);
      // Sucesso/erro só após ack, e só para o perfil que pediu: trocar de
      // perfil em voo não recebe o resultado do anterior como seu.
      const stillSameProfile = activeProfileIdRef.current === profileId;
      if (!result.success) {
        if (stillSameProfile) toast.error(friendlyGroupJoinError(result.error));
        return;
      }
      if (stillSameProfile) toast.success("Você entrou no grupo");
      queryClient.invalidateQueries({ queryKey: ["grupos"] });
      queryClient.invalidateQueries({ queryKey: ["groups"] });
      queryClient.invalidateQueries({ queryKey: ["user-group-ids"] });
    } catch {
      if (activeProfileIdRef.current === profileId) {
        toast.error("Erro ao entrar no grupo");
      }
    } finally {
      joiningKeysRef.current.delete(key);
      setJoiningKeys(new Set(joiningKeysRef.current));
    }
  }, [activeProfile, queryClient]);

  return {
    groups,
    totalCount,
    hasMore,
    isLoading,
    // Erro != vazio: a pagina distingue falha (com retry) de lista vazia.
    isError,
    error,
    refetch,
    isFetchNextPageError,
    isLoadingMore: isFetchingNextPage,
    loadMore,
    searchQuery,
    tab,
    showCreate,
    creating,
    newGroup,
    setSearchQuery,
    setTab,
    sortBy,
    setSortBy,
    setShowCreate,
    updateNewGroup,
    handleCreate,
    handleJoin,
    joiningGroupIds,
  };
}
