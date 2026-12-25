import React, { useMemo, useState } from "react";
import { toast } from "sonner";
import {
  useGrupos,
  type GroupSort,
} from "@/core/community-groups/hooks/useGrupos";
import { useHomeCommunityHref } from "@/core/routing/hooks/useHomeCommunityHref";
import { Loader2, Users } from "lucide-react";
import {
  CommunityPortalGate,
  useCommunityAccess,
} from "@/core/community-experience/access";
import { useTerritorialContext } from "@/core/routing/components/TerritorialLayout";
import {
  resolveCommunityRouteDefaultLocationId,
  resolveCommunityRouteTerritoryFilter,
} from "@/core/community-experience/utils/communityRouteTerritory";
import { GruposHeader } from "@/shared/components/grupos/GruposHeader";
import { GruposSearch } from "@/shared/components/grupos/GruposSearch";
import { GruposTabs } from "@/shared/components/grupos/GruposTabs";
import { GruposList } from "@/shared/components/grupos/GruposList";
import { CreateGroupDialog } from "@/shared/components/grupos/CreateGroupDialog";
import { GROUP_CATEGORIES } from "@/shared/constants/groupTaxonomy";
import { useInfiniteScroll } from "@/shared/hooks/useInfiniteScroll";
import { cn } from "@/shared/utils/cn";
import { SubjectBand } from "@/core/community-feed/components/SubjectBand";
import "@/core/community-feed/styles/communityIdentity.css";
import { sanitizePostCount } from "@/shared/utils/postCounts";

const SORT_OPTIONS: Array<{ id: GroupSort; label: string }> = [
  { id: "recentes", label: "Recentes" },
  { id: "populares", label: "Populares" },
  { id: "relevancia", label: "Relevância" },
];

interface GruposPageProps {
  embedded?: boolean;
}

export default function GruposPage({ embedded = false }: GruposPageProps) {
  const territorialContext = useTerritorialContext();
  const resolved = territorialContext.resolved;
  const communityHref = useHomeCommunityHref();
  const [categoryFilter, setCategoryFilter] = useState("todos");
  const communityAccess = useCommunityAccess({
    resolved,
    activeMemberIds: territorialContext.activeMemberIds,
  });
  const territoryFilter = useMemo(
    () =>
      resolveCommunityRouteTerritoryFilter(
        resolved,
        territorialContext.activeMemberIds,
      ),
    [resolved, territorialContext.activeMemberIds],
  );
  const defaultLocationId = useMemo(() => {
    return resolveCommunityRouteDefaultLocationId(
      resolved,
      territorialContext.activeMemberIds,
    );
  }, [resolved, territorialContext.activeMemberIds]);
  const {
    groups,
    totalCount,
    hasMore,
    isLoading,
    isLoadingMore,
    loadMore,
    searchQuery,
    tab,
    sortBy,
    setSortBy,
    showCreate,
    creating,
    newGroup,
    setSearchQuery,
    setTab,
    setShowCreate,
    updateNewGroup,
    handleCreate,
    handleJoin,
  } = useGrupos({
    territoryFilter,
    defaultLocationId,
  });
  const { sentinelRef } = useInfiniteScroll({
    hasMore,
    loading: isLoadingMore,
    onLoadMore: loadMore,
  });
  const myGroupsCount = groups.filter((group) => group.is_member).length;
  const visibleGroups = useMemo(
    () =>
      categoryFilter === "todos"
        ? groups
        : groups.filter(
            (group) => (group.category || "geral") === categoryFilter,
          ),
    [categoryFilter, groups],
  );
  const categoryOptions = useMemo(() => {
    const used = new Set(groups.map((group) => group.category || "geral"));
    return GROUP_CATEGORIES.filter((category) => used.has(category.id)).slice(
      0,
      12,
    );
  }, [groups]);
  const handleOpenCreateGroup = () => {
    if (!communityAccess.can.create_group) {
      toast.info(
        "Criar grupos exige participação ativa e residência verificada nesta comunidade.",
      );
      return;
    }

    setShowCreate(true);
  };

  if (communityAccess.isLoading) {
    return (
      <div
        className={
          embedded
            ? "flex min-h-48 items-center justify-center"
            : "community-scope flex min-h-screen items-center justify-center bg-background"
        }
      >
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    );
  }

  if (!communityAccess.can.join_group) {
    return (
      <div
        className={
          embedded
            ? "min-h-48"
            : "community-scope min-h-screen bg-background text-foreground"
        }
      >
        <CommunityPortalGate
          resolved={resolved}
          activeMemberIds={territorialContext.activeMemberIds}
          action="join_group"
        />
      </div>
    );
  }

  return (
    <div
      className={
        embedded
          ? "community-subject w-full min-w-0 text-foreground"
          : "community-scope community-subject min-h-screen w-full max-w-full overflow-x-hidden bg-background text-foreground"
      }
      data-subject="recomendacao"
      data-screen-subject="recomendacao"
      data-community-groups-view={embedded ? "embedded" : "standalone"}
    >
      {!embedded ? (
        <GruposHeader
          backHref={communityHref}
          onCreateClick={handleOpenCreateGroup}
        />
      ) : null}

      <div
        className={
          embedded
            ? "-mt-3 w-full min-w-0 space-y-4 sm:mt-0"
            : "mx-auto w-full max-w-[41.75rem] min-w-0 space-y-4 px-4 py-4 sm:px-6 md:py-6"
        }
      >
        <SubjectBand
          subject="recomendacao"
          icon={Users}
          headingLevel={embedded ? "h2" : "h1"}
          title={totalCount === 1 ? "1 grupo" : `${totalCount} grupos`}
          description="Gente do bairro com o mesmo assunto"
          // Fora da aba, o botão de criar já está no topo da página.
          actionLabel={embedded ? "Criar" : undefined}
          onAction={handleOpenCreateGroup}
        />

        <GruposSearch
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
        />

        <div className="flex min-w-0 items-center justify-between gap-2">
          <GruposTabs
            tab={tab}
            onTabChange={setTab}
            groupsCount={groups.length}
            myGroupsCount={myGroupsCount}
          />
          <select
            value={sortBy}
            onChange={(event) => setSortBy(event.target.value as GroupSort)}
            aria-label="Ordenar grupos"
            className="h-11 min-w-0 rounded-full border border-border bg-card px-3 text-base text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring sm:text-sm"
          >
            {SORT_OPTIONS.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </select>
        </div>

        {categoryOptions.length > 1 ? (
          <div
            role="group"
            aria-label="Assunto do grupo"
            className="-mx-4 flex gap-2 overflow-x-auto px-4 [-ms-overflow-style:none] [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0 [&::-webkit-scrollbar]:hidden"
          >
            {[
              { id: "todos", label: "Todos os assuntos" },
              ...categoryOptions,
            ].map(({ id, label }) => (
              <button
                type="button"
                key={id}
                onClick={() => setCategoryFilter(id)}
                aria-pressed={categoryFilter === id}
                className={cn(
                  "min-h-11 shrink-0 rounded-full border px-4 text-[0.9375rem] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                  categoryFilter === id
                    ? "border-transparent bg-accent text-primary"
                    : "border-border bg-card text-foreground hover:border-primary/40",
                )}
              >
                {label}
              </button>
            ))}
          </div>
        ) : null}

        <GruposList
          groups={visibleGroups.map((group) => ({
            ...group,
            members_count: sanitizePostCount(group.members_count),
          }))}
          isLoading={isLoading}
          tab={tab}
          getGroupHref={(groupId) => `${communityHref}/grupos/${groupId}`}
          onJoin={(_e, groupId) => handleJoin(groupId)}
          onTabChange={setTab}
        />
        {hasMore && (
          <div
            ref={sentinelRef}
            className="flex items-center justify-center py-3"
          >
            {isLoadingMore ? (
              <Loader2 className="h-5 w-5 animate-spin text-primary" />
            ) : null}
          </div>
        )}
      </div>

      <CreateGroupDialog
        open={showCreate}
        onOpenChange={(open) => {
          if (open) {
            handleOpenCreateGroup();
            return;
          }

          setShowCreate(false);
        }}
        newGroup={newGroup}
        onUpdateGroup={updateNewGroup}
        creating={creating}
        onSubmit={handleCreate}
      />
    </div>
  );
}
