import { useMemo, useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { RefreshCw, Search } from "lucide-react";
import {
  TrustAdminService,
  type TrustAdminAction,
  type TrustAdminCursor,
} from "@/core/trust";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { Input } from "@/shared/components/ui/input";
import { Button } from "@/shared/components/ui/button";
import { Badge } from "@/shared/components/ui/badge";
import {
  TRUST_ADMIN_ACTIONS_PAGE_SIZE,
  filterTrustAdminActions,
  nextTrustAdminActionsCursor,
  resolveTrustAdminActionsLogState,
} from "./trustAdminActionsLogState";

function formatDate(dateIso: string) {
  return new Date(dateIso).toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function actionLabel(actionType: TrustAdminAction["action_type"]) {
  switch (actionType) {
    case "warning":
      return "Aviso";
    case "temporary_restriction":
      return "Restricao temporaria";
    case "clear_restriction":
      return "Desbloqueio";
    default:
      return actionType;
  }
}

export function TrustAdminActionsLog() {
  const [search, setSearch] = useState("");
  const {
    data,
    error,
    isLoading,
    isError,
    isFetching,
    isFetchingNextPage,
    hasNextPage,
    fetchNextPage,
    refetch,
  } = useInfiniteQuery({
    queryKey: ["admin", "trust-admin-actions-log"],
    queryFn: ({ pageParam }) =>
      TrustAdminService.listActions({
        limit: TRUST_ADMIN_ACTIONS_PAGE_SIZE,
        cursor: pageParam,
      }),
    initialPageParam: null as TrustAdminCursor | null,
    getNextPageParam: (lastPage) => nextTrustAdminActionsCursor(lastPage),
    staleTime: 30_000,
  });

  const actions = useMemo(
    () => data?.pages.flatMap((page) => page) ?? [],
    [data],
  );
  const filtered = useMemo(
    () => filterTrustAdminActions(actions, search),
    [actions, search],
  );
  const { state, isStale } = resolveTrustAdminActionsLogState({
    isLoading,
    isError,
    loadedCount: actions.length,
  });
  const searching = search.trim().length > 0;


  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-3">
          <CardTitle>
            Audit Log de moderacao ({actions.length}
            {hasNextPage ? "+" : ""} carregadas)
          </CardTitle>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void refetch()}
            disabled={isFetching}
          >
            <RefreshCw className={`mr-2 h-4 w-4 ${isFetching ? "animate-spin" : ""}`} />
            Atualizar
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Buscar nas acoes carregadas por acao, motivo, perfil ou admin"
            className="pl-9"
          />
        </div>

        {isStale ? (
          <p className="text-sm text-destructive">
            Falha ao atualizar a auditoria; exibindo as acoes ja carregadas, que
            podem estar desatualizadas.
          </p>
        ) : null}

        {state === "loading" ? (
          <p className="py-8 text-center text-sm text-muted-foreground">Carregando auditoria...</p>
        ) : state === "error" ? (
          <div className="space-y-3 py-8 text-center">
            <p className="text-sm text-destructive">
              Erro ao carregar a auditoria de moderacao
              {error instanceof Error && error.message ? `: ${error.message}` : "."}
            </p>
            <Button variant="outline" size="sm" onClick={() => void refetch()}>
              Tentar novamente
            </Button>
          </div>
        ) : state === "empty" ? (
          <p className="py-8 text-center text-sm text-muted-foreground">
            Nenhuma acao administrativa registrada.
          </p>
        ) : filtered.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">
            Nenhuma acao carregada corresponde a busca.
            {hasNextPage ? " Ha acoes mais antigas ainda nao carregadas." : ""}
          </p>
        ) : (
          <div className="space-y-2">
            {filtered.map((item) => (
              <div key={item.id} className="rounded-lg border p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline">{actionLabel(item.action_type)}</Badge>
                  <Badge variant="secondary">{item.subject_role}</Badge>
                  <span className="text-xs text-muted-foreground">{formatDate(item.created_at)}</span>
                </div>
                <p className="mt-2 text-sm font-medium">{item.reason}</p>
                {item.notes ? <p className="mt-1 text-xs text-muted-foreground">{item.notes}</p> : null}
                <p className="mt-2 text-xs text-muted-foreground">
                  Perfil alvo #{item.subject_profile_id.slice(0, 8)} - Admin #
                  {item.applied_by_profile_id.slice(0, 8)}
                </p>
              </div>
            ))}
          </div>
        )}

        {state === "ready" && hasNextPage ? (
          <div className="flex items-center justify-between gap-3 pt-1">
            <p className="text-xs text-muted-foreground">
              {searching
                ? "A busca cobre apenas as acoes carregadas."
                : "Exibindo as acoes mais recentes carregadas."}
            </p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void fetchNextPage()}
              disabled={isFetchingNextPage}
            >
              {isFetchingNextPage ? "Carregando..." : "Carregar mais antigas"}
            </Button>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
