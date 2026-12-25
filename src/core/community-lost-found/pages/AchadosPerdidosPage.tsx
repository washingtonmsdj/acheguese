import React from "react";

import { useState, useEffect, useCallback, useMemo } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useNavigate, useOutletContext } from "react-router-dom";
import { toast } from "sonner";
import {
  Search,
  Plus,
  MapPin,
  CheckCircle2,
  Loader2,
  Eye,
  EyeOff,
} from "lucide-react";
import { Input } from "@/shared/components/ui/input";
import { Button } from "@/shared/components/ui/button";
import { Badge } from "@/shared/components/ui/badge";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { useAppUrls } from "@/core/routing/hooks"; // ✅ SSOT URLs
import { createLocationRepository } from "@/core/location/repositories/createLocationRepository";
import {
  CommunityPortalGate,
  useCommunityAccess,
} from "@/core/community-experience/access";
import type { TerritorialLayoutContext } from "@/core/routing/components/TerritorialLayout";
import { useUserTerritory } from "@/core/location/hooks/useUserTerritory";
import { resolveCommunityRouteTerritoryFilter } from "@/core/community-experience/utils/communityRouteTerritory";
import type { TerritoryFilter } from "@/core/location";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import { cn } from "@/shared/utils/cn";
import { motion } from "framer-motion";
import { format } from "date-fns";
import { ptBR } from "@/shared/utils/dateLocale";
import { useInfiniteScroll } from "@/shared/hooks/useInfiniteScroll";
import {
  lostFoundService,
  type LostFoundPageCursor,
} from "@/core/community-lost-found/services";
import { QUERY_KEYS } from "@/shared/utils/queryClient";
import {
  getLostFoundCategoryLabel,
  LOST_FOUND_FILTER_OPTIONS,
} from "@/shared/validation/schemas/lostfound.schema";
import { getRecordValue } from "@/shared/utils/recordLookup";
import { SafeImage } from "@/shared/components/security/SafeImage";
import { resolveMediaAssetSource } from "@/core/media";
import { resolveLostFoundEmptyState } from "@/core/community-lost-found/lostFoundEmptyState";
type LostFoundTipoFilter = "todos" | "perdido" | "achado";
const LOST_FOUND_PAGE_SIZE = 20;

interface LostFoundItem {
  id: string;
  tipo: string;
  categoria: string;
  titulo: string;
  descricao: string;
  foto_url: string;
  bairro_publico: string;
  location_id: string | null;
  data_ocorrido: string;
  resolvido: boolean;
  created_at: string;
}

export default function AchadosPerdidosPage() {
  const navigate = useNavigate();
  const appUrls = useAppUrls(); // ✅ SSOT URLs
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");

  useEffect(() => {
    const timeoutId = window.setTimeout(
      () => setDebouncedSearch(search.trim()),
      250,
    );
    return () => window.clearTimeout(timeoutId);
  }, [search]);
  const [filterTipo, setFilterTipo] = useState<LostFoundTipoFilter>("todos");
  const [filterCategoria, setFilterCategoria] = useState("todos");
  const [locationLabels, setLocationLabels] = useState<Record<string, string>>(
    {},
  );

  // ✅ Verificação de autenticação
  const territorialContext =
    useOutletContext<TerritorialLayoutContext | null>() ?? null;
  const { homeDistrict, homeCity } = useUserTerritory();
  const resolved = useMemo(
    () =>
      territorialContext?.resolved ??
      (homeDistrict
        ? ({ kind: "location", location: homeDistrict } as const)
        : homeCity
          ? ({ kind: "location", location: homeCity } as const)
          : null),
    [homeCity, homeDistrict, territorialContext?.resolved],
  );
  const activeMemberIds = useMemo(
    () => territorialContext?.activeMemberIds ?? [],
    [territorialContext?.activeMemberIds],
  );
  const communityAccess = useCommunityAccess({
    resolved,
    activeMemberIds,
  });
  const territoryFilter = useMemo<TerritoryFilter>(
    () => resolveCommunityRouteTerritoryFilter(resolved, activeMemberIds),
    [activeMemberIds, resolved],
  );

  const lostFoundQuery = useInfiniteQuery({
    queryKey: QUERY_KEYS.community.lostFound({
      tipo: filterTipo,
      categoria: filterCategoria,
      search: debouncedSearch,
      territoryFilter,
    }),
    queryFn: ({ pageParam }) =>
      lostFoundService.getPostsPage(
        {
          tipo: filterTipo,
          categoria: filterCategoria,
          search: debouncedSearch || undefined,
          territoryFilter,
        },
        pageParam as LostFoundPageCursor | null,
        LOST_FOUND_PAGE_SIZE,
      ),
    initialPageParam: null as LostFoundPageCursor | null,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    enabled: territoryFilter.scope !== "none",
    staleTime: 30_000,
  });

  const items = useMemo<LostFoundItem[]>(
    () =>
      (lostFoundQuery.data?.pages ?? []).flatMap((pageData) =>
        pageData.items.map((post) => ({
          id: post.id,
          tipo: post.tipo,
          categoria: post.categoria,
          titulo: post.titulo,
          descricao: post.descricao || "",
          foto_url:
            resolveMediaAssetSource(post.imagens?.[0], "post_image") ?? "",
          bairro_publico: "",
          location_id: post.location_id ?? null,
          data_ocorrido: post.data_perdido || "",
          resolvido: post.resolvido || false,
          created_at: post.created_at || "",
        })),
      ),
    [lostFoundQuery.data?.pages],
  );
  const initialLoading = lostFoundQuery.isLoading;
  const loading = lostFoundQuery.isFetchingNextPage;
  const hasMore = Boolean(lostFoundQuery.hasNextPage);
  const loadMore = useCallback(() => {
    if (!lostFoundQuery.hasNextPage || lostFoundQuery.isFetchingNextPage)
      return;
    void lostFoundQuery.fetchNextPage();
  }, [lostFoundQuery]);

  useEffect(() => {
    if (lostFoundQuery.isError) {
      toast.error("Nao foi possivel carregar os itens desta comunidade.");
    }
  }, [lostFoundQuery.isError]);

  useEffect(() => {
    const missingLocationIds = Array.from(
      new Set(
        items
          .map((item) => item.location_id)
          .filter(
            (id): id is string =>
              Boolean(id) && !getRecordValue(locationLabels, id),
          ),
      ),
    );

    if (missingLocationIds.length === 0) return;

    let cancelled = false;
    const repo = createLocationRepository();

    Promise.all(
      missingLocationIds.map(async (id) => {
        const location = await repo.findById(id);
        return [id, location?.name ?? "Território não informado"] as const;
      }),
    ).then((entries) => {
      if (cancelled) return;
      setLocationLabels((current) => ({
        ...current,
        ...Object.fromEntries(entries),
      }));
    });

    return () => {
      cancelled = true;
    };
  }, [items, locationLabels]);

  const { sentinelRef } = useInfiniteScroll({
    hasMore,
    loading,
    onLoadMore: loadMore,
  });

  const resolveItemTerritoryLabel = (item: LostFoundItem) => {
    if (item.location_id) {
      return (
        getRecordValue(locationLabels, item.location_id) ??
        "Carregando território..."
      );
    }

    return item.bairro_publico || "Território não informado";
  };

  // Busca/filtros são do servidor (308B): items já é a página filtrada;
  // refiltrar no cliente só enxergaria a página carregada.
  const filtered = items;
  const filteredEmptyState = resolveLostFoundEmptyState({
    tipo: filterTipo,
    categoria: filterCategoria,
    search: debouncedSearch,
  });
  const handleOpenCreateLostFound = () => {
    if (!communityAccess.can.create_post) {
      toast.info(
        "Publicar achados e perdidos exige participacao ativa nesta comunidade.",
      );
      return;
    }

    navigate(appUrls.community.newLostAndFound);
  };

  if (communityAccess.isLoading) {
    return (
      <div className="min-h-screen bg-[#12181B] flex items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-teal-400" />
      </div>
    );
  }

  if (!communityAccess.can.view_member_feed) {
    return (
      <div className="min-h-screen bg-[#12181B] text-white">
        <CommunityPortalGate
          resolved={resolved}
          activeMemberIds={activeMemberIds}
          action="view_member_feed"
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col pb-20">
      <div className="px-4 pt-4 pb-2">
        <div className="flex items-center justify-between mb-1">
          <div>
            <h1 className="text-xl font-bold font-display">
              Achados e Perdidos
            </h1>
            <p className="text-sm text-muted-foreground">
              Ajude a comunidade a encontrar o que perdeu
            </p>
          </div>
          <Button size="sm" onClick={handleOpenCreateLostFound}>
            <Plus className="h-4 w-4 mr-1" /> Publicar
          </Button>
        </div>
        <div className="relative mt-2">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Buscar itens..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9 h-9 text-sm"
          />
        </div>
      </div>

      {/* Tipo filter */}
      <div className="flex gap-2 px-4 py-2">
        {[
          { id: "todos", label: "Todos", color: "" },
          { id: "perdido", label: "Perdidos", color: "text-destructive" },
          {
            id: "achado" as const,
            label: "Encontrados",
            color: "text-success",
          },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setFilterTipo(t.id as LostFoundTipoFilter)}
            className={cn(
              "px-3 py-1.5 rounded-full border text-xs font-medium transition-all",
              filterTipo === t.id
                ? "bg-primary/10 border-primary text-primary"
                : "bg-card border-border",
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Categoria filter */}
      <div className="flex gap-2 px-4 pb-2 overflow-x-auto">
        {LOST_FOUND_FILTER_OPTIONS.map((cat) => (
          <button
            key={cat.id}
            onClick={() => setFilterCategoria(cat.id)}
            className={cn(
              "flex items-center gap-1 px-2.5 py-1 rounded-full border text-xs font-medium transition-all flex-shrink-0",
              filterCategoria === cat.id
                ? "bg-primary/10 border-primary text-primary"
                : "bg-card border-border",
            )}
          >
            {cat.label}
          </button>
        ))}
      </div>

      {/* List */}
      <div className="flex flex-col gap-3 px-4 py-2">
        {initialLoading ? (
          Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-28 w-full rounded-xl" />
          ))
        ) : lostFoundQuery.isError && items.length === 0 ? (
          // Erro ≠ vazio: falha inicial não é "nenhum item" (onda 286B).
          <div className="text-center py-12">
            <Search
              className="h-10 w-10 mx-auto mb-3 text-muted-foreground"
              aria-hidden="true"
            />
            <p className="text-sm text-muted-foreground mb-3">
              Não foi possível carregar os itens desta comunidade.
            </p>
            <Button
              variant="outline"
              onClick={() => void lostFoundQuery.refetch()}
            >
              Tentar novamente
            </Button>
          </div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-12">
            <Search
              className="h-10 w-10 mx-auto mb-3 text-muted-foreground"
              aria-hidden="true"
            />
            {filteredEmptyState ? (
              // Vazio filtrado não é "nenhum item publicado" (onda 325B).
              <>
                <p className="text-sm text-muted-foreground mb-3">
                  {filteredEmptyState.message}
                </p>
                <Button
                  variant="outline"
                  onClick={() => {
                    setFilterTipo("todos");
                    setFilterCategoria("todos");
                    setSearch("");
                  }}
                >
                  Limpar filtros
                </Button>
              </>
            ) : debouncedSearch ? (
              <p className="text-sm text-muted-foreground mb-3">
                Nenhum item corresponde à busca.
              </p>
            ) : (
              <>
                <p className="text-sm text-muted-foreground mb-3">
                  Nenhum item publicado ainda.
                </p>
                <Button
                  variant="outline"
                  onClick={handleOpenCreateLostFound} // ✅ SSOT
                >
                  Publicar item
                </Button>
              </>
            )}
          </div>
        ) : (
          items.map((item, i) => (
            <motion.div
              key={item.id}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: Math.min(i, 5) * 0.04 }}
              onClick={() =>
                navigate(appUrls.community.lostAndFoundDetail(item.id))
              }
              className={cn(
                "flex gap-3 bg-card rounded-xl border p-3 cursor-pointer hover:shadow-md transition-shadow",
                item.resolvido && "opacity-60",
              )}
            >
              {item.foto_url ? (
                <SafeImage
                  src={item.foto_url}
                  alt={item.titulo}
                  className="h-20 w-20 rounded-xl object-cover flex-shrink-0"
                />
              ) : (
                <div className="h-20 w-20 rounded-xl bg-secondary flex items-center justify-center flex-shrink-0 px-2 text-center">
                  <span className="text-[11px] font-semibold leading-tight text-muted-foreground">
                    {getLostFoundCategoryLabel(item.categoria)}
                  </span>
                </div>
              )}
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 mb-0.5">
                  <Badge
                    variant={
                      item.tipo === "perdido" ? "destructive" : "default"
                    }
                    className="text-[10px] px-1.5 py-0"
                  >
                    {item.tipo === "perdido" ? "Perdido" : "Encontrado"}
                  </Badge>
                  {item.resolvido && (
                    <Badge
                      variant="secondary"
                      className="text-[10px] px-1.5 py-0 gap-0.5"
                    >
                      <CheckCircle2 className="h-2.5 w-2.5" /> Resolvido
                    </Badge>
                  )}
                </div>
                <h3 className="text-sm font-bold truncate">{item.titulo}</h3>
                <p className="text-xs text-muted-foreground line-clamp-1 mt-0.5">
                  {item.descricao}
                </p>
                <div className="flex items-center gap-3 mt-1.5 text-xs text-muted-foreground">
                  <span className="flex items-center gap-0.5">
                    <MapPin className="h-3 w-3" />
                    {resolveItemTerritoryLabel(item)}
                  </span>
                  {item.data_ocorrido && (
                    <span>
                      {format(
                        new Date(item.data_ocorrido + "T12:00:00"),
                        "dd/MM/yyyy",
                      )}
                    </span>
                  )}
                </div>
              </div>
            </motion.div>
          ))
        )}
        {loading && !initialLoading && (
          <div className="flex justify-center py-4">
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
          </div>
        )}
        {lostFoundQuery.isFetchNextPageError && items.length > 0 && (
          <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-center">
            <p className="text-sm text-destructive mb-2">
              Não foi possível carregar mais itens. Exibindo os já
              carregados.
            </p>
            <Button variant="outline" size="sm" onClick={loadMore}>
              Tentar novamente
            </Button>
          </div>
        )}
        <div ref={sentinelRef} className="h-1" />
      </div>
    </div>
  );
}
