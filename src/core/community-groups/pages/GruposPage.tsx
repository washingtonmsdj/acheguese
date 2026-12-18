import React, { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { useGrupos, type GroupSort } from "@/core/community-groups/hooks/useGrupos";
import { useHomeCommunityHref } from "@/core/routing/hooks/useHomeCommunityHref";
import { Hash, Loader2, Lock, Sparkles, Users } from "lucide-react";
import { CommunityPortalGate, useCommunityAccess } from "@/core/community-experience/access";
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
    isError,
    refetch,
    isFetchNextPageError,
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
    joiningGroupIds,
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
  const openGroupsCount = groups.filter((group) => !group.is_private).length;
  const visibleGroups = useMemo(
    () => categoryFilter === "todos"
      ? groups
      : groups.filter((group) => (group.category || "geral") === categoryFilter),
    [categoryFilter, groups],
  );
  // A taxonomia e a fonte das categorias (SSOT): derivar os chips da pagina
  // carregada escondia categorias que so existem em paginas seguintes.
  const categoryOptions = GROUP_CATEGORIES;
  // O filtro de categoria e aplicado no cliente sobre as paginas carregadas
  // (a RPC nao recebe categoria). Com paginas restantes, o resultado e
  // parcial: completar a paginacao antes de afirmar vazio/total.
  const categoryIncomplete = categoryFilter !== "todos" && hasMore;
  useEffect(() => {
    if (categoryIncomplete && !isLoading && !isLoadingMore) {
      loadMore();
    }
  }, [categoryIncomplete, isLoading, isLoadingMore, loadMore, groups.length]);
  // Contadores derivados da pagina carregada sao piso, nao total, enquanto
  // houver pagina restante.
  const formatLoadedCount = (count: number) => (hasMore ? `${count}+` : `${count}`);
  const handleOpenCreateGroup = () => {
    if (!communityAccess.can.create_group) {
      toast.info("Criar grupos exige participacao ativa e residencia verificada nesta comunidade.");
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
            : "flex min-h-screen items-center justify-center bg-[#0b1417]"
        }
      >
        <Loader2 className="h-6 w-6 animate-spin text-teal-400" />
      </div>
    );
  }

  if (!communityAccess.can.join_group) {
    return (
      <div className={embedded ? "min-h-48 text-white" : "min-h-screen bg-[#0b1417] text-white"}>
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
          ? "w-full min-w-0 text-white"
          : "min-h-screen w-full max-w-full overflow-x-hidden bg-[#0b1417] text-white"
      }
      data-community-groups-view={embedded ? "embedded" : "standalone"}
    >
      {!embedded ? (
        <GruposHeader backHref={communityHref} onCreateClick={handleOpenCreateGroup} />
      ) : null}

      <div
        className={
          embedded
            ? "w-full min-w-0 space-y-3"
            : "mx-auto w-full max-w-6xl min-w-0 space-y-4 px-3 py-4 sm:px-4 md:space-y-5 md:px-6 md:py-5"
        }
      >
        <section className="overflow-hidden rounded-2xl border border-teal-400/15 bg-[radial-gradient(1200px_220px_at_0%_0%,rgba(45,212,191,0.14),transparent),#0f191d] p-3.5 shadow-2xl shadow-black/20 md:p-5">
          <div className="flex min-w-0 flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div className="min-w-0">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-teal-300/25 bg-teal-400/10 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide text-teal-200">
                <Sparkles className="h-3 w-3" />
                Comunidade ativa
              </div>
              <h1
                className={
                  embedded
                    ? "mt-2 break-words text-xl font-semibold leading-tight text-white sm:text-2xl"
                    : "mt-2 break-words text-2xl font-semibold leading-tight text-white sm:text-3xl md:text-4xl"
                }
              >
                {embedded ? "Grupos da comunidade" : "Grupos do bairro, com foco no que importa"}
              </h1>
              <p className="mt-2 max-w-2xl text-[13px] leading-relaxed text-white/70 sm:text-sm">
                {embedded
                  ? "Encontre conversas locais organizadas por tema, participe ou crie um novo grupo."
                  : "Entre em conversas locais por tema e mantenha tudo organizado: moradores, serviços, comércio e suporte da comunidade em um só lugar."}
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setTab("meus")}
                  className="rounded-full border border-white/10 bg-white/[0.06] px-3 py-1.5 text-[11px] font-medium text-white/90 hover:bg-white/[0.1]"
                >
                  Ver meus grupos
                </button>
                <button
                  type="button"
                  onClick={handleOpenCreateGroup}
                  className="rounded-full border border-teal-300/40 bg-teal-400/15 px-3 py-1.5 text-[11px] font-semibold text-teal-100 hover:bg-teal-400/25"
                >
                  Criar grupo
                </button>
              </div>
            </div>

            <div className="grid min-w-0 grid-cols-2 gap-1.5 sm:gap-2 lg:w-[380px]">
              {[
                { label: "grupos", value: totalCount, icon: Hash },
                { label: "meus", value: formatLoadedCount(myGroupsCount), icon: Users },
              ].map(({ label, value, icon: Icon }) => (
                <div key={label} className="min-w-0 rounded-xl border border-white/10 bg-black/25 p-2.5 sm:p-3">
                  <Icon className="mb-1.5 h-3.5 w-3.5 text-teal-200 sm:mb-2 sm:h-4 sm:w-4" />
                  <p className="truncate text-base font-semibold sm:text-lg">{value}</p>
                  <p className="truncate text-[10px] uppercase tracking-wide text-white/55 sm:text-[11px]">{label}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="min-w-0">
          <main className="min-w-0 space-y-4">
            <div className="rounded-2xl border border-white/10 bg-white/[0.035] p-2.5 sm:p-3 md:p-4">
              <div className="grid min-w-0 gap-3 md:grid-cols-[minmax(0,1fr)_18rem]">
                <GruposSearch
                  searchQuery={searchQuery}
                  onSearchChange={setSearchQuery}
                />
                <GruposTabs
                  tab={tab}
                  joiningGroupIds={joiningGroupIds}
              onTabChange={setTab}
                  groupsCount={tab === "todos" ? totalCount : groups.length}
                  myGroupsCount={tab === "meus" ? totalCount : myGroupsCount}
                />
              </div>
              <div className="mt-3 flex items-center gap-1.5 overflow-x-auto pb-1">
                {SORT_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setSortBy(opt.id)}
                    className={`shrink-0 rounded-full border px-2.5 py-1 text-[11px] sm:text-xs ${
                      sortBy === opt.id
                        ? "border-teal-300 bg-teal-400/15 text-teal-100"
                        : "border-white/10 bg-white/[0.03] text-white/55 hover:text-white"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="min-w-0 rounded-2xl border border-white/10 bg-white/[0.035] p-2.5 sm:p-3 md:p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <h2 className="text-xs font-semibold text-white sm:text-sm">Categorias</h2>
                  <span className="text-xs text-white/55">{formatLoadedCount(visibleGroups.length)} visiveis</span>
                </div>
                <div className="grid min-w-0 grid-cols-2 gap-1.5 sm:flex sm:items-center sm:gap-2">
                  <div className="flex items-center justify-between gap-1 rounded-lg border border-white/10 bg-black/20 px-2 py-1 text-[11px]">
                    <span className="inline-flex items-center gap-1 text-white/60">
                      <Lock className="h-3.5 w-3.5 text-amber-300" />
                      abertos
                    </span>
                    <span className="font-semibold text-white">{formatLoadedCount(openGroupsCount)}</span>
                  </div>
                  <div className="flex items-center justify-between gap-1 rounded-lg border border-white/10 bg-black/20 px-2 py-1 text-[11px]">
                    <span className="inline-flex items-center gap-1 text-white/60">
                      <Users className="h-3.5 w-3.5 text-teal-300" />
                      participando
                    </span>
                    <span className="font-semibold text-white">{formatLoadedCount(myGroupsCount)}</span>
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setCategoryFilter("todos")}
                    className={`rounded-full border px-2.5 py-1.5 text-[11px] font-medium transition-colors sm:px-3 sm:text-xs ${
                    categoryFilter === "todos"
                      ? "border-teal-300 bg-teal-400/15 text-teal-100"
                      : "border-white/10 bg-white/[0.03] text-white/55 hover:text-white"
                  }`}
                >
                  Todos
                </button>
                {categoryOptions.map((category) => (
                  <button
                    type="button"
                    key={category.id}
                    onClick={() => setCategoryFilter(category.id)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-[11px] font-medium transition-colors sm:gap-2 sm:px-3 sm:text-xs ${
                      categoryFilter === category.id
                        ? "border-teal-300 bg-teal-400/15 text-teal-100"
                        : "border-white/10 bg-white/[0.03] text-white/55 hover:text-white"
                    }`}
                  >
                    <span className="text-[10px] font-bold">{category.token}</span>
                    {category.label}
                  </button>
                ))}
              </div>
            </div>

            {isError ? (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-red-400/30 bg-red-400/10 p-3 text-sm text-red-100"
              >
                <span>
                  {isFetchNextPageError && groups.length > 0
                    ? "Não foi possível carregar mais grupos. A lista pode estar incompleta."
                    : "Não foi possível carregar os grupos. Isso não significa que não há grupos."}
                </span>
                <button
                  type="button"
                  onClick={() => void refetch()}
                  className="rounded-full border border-red-300/40 px-3 py-1 text-xs font-semibold hover:bg-red-400/20"
                >
                  Tentar novamente
                </button>
              </div>
            ) : null}

            {categoryIncomplete && visibleGroups.length > 0 ? (
              <p className="text-xs text-white/55">
                Carregando mais grupos para completar esta categoria…
              </p>
            ) : null}
            <GruposList
              groups={visibleGroups.map((group) => ({
                ...group,
                members_count: sanitizePostCount(group.members_count),
              }))}
              isLoading={isLoading || (categoryIncomplete && visibleGroups.length === 0)}
              isError={isError}
              onRetry={() => void refetch()}
              tab={tab}
              getGroupHref={(groupId) => `${communityHref}/grupos/${groupId}`}
              onJoin={(_e, groupId) =>
                handleJoin(
                  groupId,
                  groups.find((group) => group.id === groupId)?.join_policy,
                )
              }
              onTabChange={setTab}
            />
            {hasMore && (
              <div ref={sentinelRef} className="flex items-center justify-center py-3">
                {isLoadingMore ? <Loader2 className="h-5 w-5 animate-spin text-teal-400" /> : null}
              </div>
            )}
          </main>
        </section>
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
