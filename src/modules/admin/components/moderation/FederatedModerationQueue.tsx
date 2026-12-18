import { ExternalLink, RefreshCw, ShieldAlert } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";

import {
  isAdminPanelEnabled,
  isAdminSurfaceEnabled,
  type AdminSurfaceKey,
} from "@/shared/config/adminSurfaceScope";
import { resolveAdminNavPath } from "@/modules/admin/config/adminNavigation.config";
import { useFederatedModerationQueue } from "@/modules/admin/hooks/useFederatedModerationQueue";
import {
  FEDERATED_MODERATION_DOMAINS,
  type FederatedModerationDomain,
  type FederatedModerationState,
} from "@/core/moderation/services/FederatedModerationQueueService";
import { Button } from "@/shared/components/ui/button";
import { resolveFederatedModerationQueueState } from "./federatedModerationQueueState";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";

const DOMAIN_LABELS: Record<FederatedModerationDomain, string> = {
  community_content: "Conteudo comunitario",
  classified: "Classificados",
  vaga: "Vagas",
  review: "Avaliacoes",
  ride: "Corridas",
  group_message: "Grupos",
  community_direct: "Mensagens diretas",
  community_alert: "Alertas comunitarios",
  community_issue: "Problemas comunitarios",
  business_profile: "Perfis de empresas",
};

/**
 * Domínio federado → superfície admin dona (null = painel embutido nesta
 * página). O link e a visibilidade derivam do registry SSOT: domínio de
 * módulo pausado não aparece no filtro, não lista itens e não gera link
 * para rota suprimida. Nenhum literal "/admin/..." aqui.
 */
const DOMAIN_SURFACES: Record<
  FederatedModerationDomain,
  AdminSurfaceKey | null
> = {
  community_content: null,
  classified: "classificados-denuncias",
  vaga: "vagas",
  review: "services",
  ride: "reports-passageiros",
  group_message: "mensagens",
  community_direct: "mensagens",
  community_alert: "community-alerts",
  community_issue: "community-issues",
  business_profile: "empresas",
};

export function isFederatedDomainEnabled(
  domain: FederatedModerationDomain,
): boolean {
  const surface = DOMAIN_SURFACES[domain];
  if (surface === null) {
    return isAdminPanelEnabled("moderacao.community-content");
  }
  return isAdminSurfaceEnabled(surface);
}

export function resolveFederatedDomainRoute(
  domain: FederatedModerationDomain,
): string | null {
  const surface = DOMAIN_SURFACES[domain];
  if (surface === null || !isAdminSurfaceEnabled(surface)) {
    return null;
  }
  const path = resolveAdminNavPath(surface);
  // Denuncias de classificados vivem na secao ancorada da pagina
  // (destino direto da triagem, preservado da main).
  return surface === "classificados-denuncias" && path
    ? `${path}#denuncias-anuncios`
    : path;
}

const STATE_LABELS: Record<FederatedModerationState, string> = {
  open: "Pendentes",
  resolved: "Resolvidas",
  dismissed: "Descartadas",
};

function humanizeCode(value: string): string {
  const normalized = value.replace(/[_-]+/g, " ").trim();
  return normalized.charAt(0).toUpperCase() + normalized.slice(1);
}

function formatTimestamp(value: string): string {
  return new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(new Date(value));
}

export function FederatedModerationQueue() {
  const [state, setState] = useState<FederatedModerationState>("open");
  const [domain, setDomain] = useState<FederatedModerationDomain | "all">(
    "all",
  );
  const enabledDomains = FEDERATED_MODERATION_DOMAINS.filter(
    isFederatedDomainEnabled,
  );
  const query = useFederatedModerationQueue({
    state,
    domain: domain === "all" ? undefined : domain,
  });
  const visibleItems = query.items.filter((item) =>
    isFederatedDomainEnabled(item.domain),
  );
  const viewState = resolveFederatedModerationQueueState({
    isLoading: query.isLoading,
    isError: query.isError,
    hasProvenData: query.data !== undefined,
    itemCount: visibleItems.length,
  });

  return (
    <section
      className="overflow-hidden rounded-lg border bg-card"
      aria-labelledby="federated-moderation-title"
    >
      <div className="flex flex-col gap-3 border-b p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h2
            id="federated-moderation-title"
            className="flex items-center gap-2 text-base font-semibold"
          >
            <ShieldAlert className="h-4 w-4 text-primary" />
            Triagem federada
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Leitura unificada; decisoes continuam no dominio responsavel.
          </p>
        </div>

        <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_2.5rem] gap-2 sm:flex">
          <Select
            value={state}
            onValueChange={(value) =>
              setState(value as FederatedModerationState)
            }
          >
            <SelectTrigger className="h-10 min-w-0 sm:w-36" aria-label="Estado da fila">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Object.entries(STATE_LABELS).map(([value, label]) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={domain}
            onValueChange={(value) =>
              setDomain(value as FederatedModerationDomain | "all")
            }
          >
            <SelectTrigger className="h-10 min-w-0 sm:w-52" aria-label="Dominio da fila">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos os dominios</SelectItem>
              {enabledDomains.map((value) => (
                <SelectItem key={value} value={value}>
                  {DOMAIN_LABELS[value]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Button
            type="button"
            size="icon"
            variant="outline"
            className="h-10 w-10"
            onClick={() => void query.refetch()}
            disabled={query.isFetching}
            title="Atualizar triagem"
            aria-label="Atualizar triagem"
          >
            <RefreshCw
              className={`h-4 w-4 ${query.isFetching ? "animate-spin" : ""}`}
            />
          </Button>
        </div>
      </div>

      {viewState === "stale" ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-destructive/10 px-4 py-2">
          <p className="text-sm text-destructive">
            Nao foi possivel atualizar a triagem; mostrando a ultima leitura
            provada.
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void query.refetch()}
            disabled={query.isFetching}
          >
            Tentar novamente
          </Button>
        </div>
      ) : null}

      {viewState === "loading" ? (
        <p className="p-6 text-center text-sm text-muted-foreground">
          Carregando triagem...
        </p>
      ) : viewState === "error" ? (
        <div className="p-6 text-center">
          <p className="text-sm text-destructive">
            Nao foi possivel carregar a triagem federada.
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="mt-3"
            onClick={() => void query.refetch()}
          >
            Tentar novamente
          </Button>
        </div>
      ) : visibleItems.length === 0 ? (
        <p className="p-6 text-center text-sm text-muted-foreground">
          {query.items.length === 0
            ? "Nenhum item neste filtro."
            : "Nenhum item de domínio ativo neste filtro."}
        </p>
      ) : (
        <div className="divide-y">
          {visibleItems.map((item) => {
            const domainRoute = resolveFederatedDomainRoute(item.domain);
            return (
              <article
                key={`${item.domain}:${item.reportId}`}
                className="grid gap-3 p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold">
                      {DOMAIN_LABELS[item.domain]}
                    </span>
                    {item.reportCount > 1 ? (
                      <span className="rounded border px-1.5 py-0.5 text-xs text-muted-foreground">
                        {item.reportCount} denuncias
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-1 truncate text-sm text-muted-foreground">
                    {humanizeCode(item.reasonCode)} · {humanizeCode(item.sourceStatus)}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {formatTimestamp(item.createdAt)} · alvo {item.targetId.slice(0, 8)}
                  </p>
                </div>

                {item.domain === "community_content" &&
                isAdminPanelEnabled("moderacao.community-content") ? (
                  <Button asChild variant="outline" size="sm">
                    <a href="#community-content-moderation-title">
                      Abrir fila
                      <ExternalLink className="ml-2 h-4 w-4" />
                    </a>
                  </Button>
                ) : domainRoute ? (
                  <Button asChild variant="outline" size="sm">
                    <Link to={domainRoute}>
                      Abrir fila
                      <ExternalLink className="ml-2 h-4 w-4" />
                    </Link>
                  </Button>
                ) : null}
              </article>
            );
          })}
        </div>
      )}

      {query.hasNextPage ? (
        <div className="border-t p-3 text-center">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => void query.fetchNextPage()}
            disabled={query.isFetchingNextPage}
          >
            {query.isFetchingNextPage ? "Carregando..." : "Carregar mais"}
          </Button>
        </div>
      ) : null}
    </section>
  );
}
