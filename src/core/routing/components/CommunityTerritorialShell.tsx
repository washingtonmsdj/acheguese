import { useEffect, useLayoutEffect, useMemo } from "react";
import { Outlet, useLocation, useParams } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import { AlertTriangle } from "lucide-react";
import { PageLoader } from "@/shared/components/loading/PageLoader";
import { useResolveTerritoryFromUrl } from "@/core/routing/hooks/useResolveTerritoryFromUrl";
import { useGroupAvailability } from "@/core/territorial/hooks/useGroupAvailability";
import type { GroupModuleAvailability } from "@/core/territorial/types";
import { ModuleKey } from "@/core/rollout/types";
import { ErrorBoundary } from "@/shared/components/errors/ErrorBoundary";
import { lastTerritoryStore } from "@/core/routing/stores/LastTerritoryStore";
import { TerritorialSEO } from "@/core/routing/seo/TerritorialSEO";
import type { TerritorialLayoutContext } from "./TerritorialLayout";
import { TerritorialNotFound } from "./TerritorialNotFound";
import {
  buildCommunityTerritoryUrl,
  MODULE_SLUGS,
} from "@/core/routing/utils/territoryUrls";
import { resolveSeoPolicy } from "@/core/routing/seo/territorialSeoPolicy";
import {
  isCommunityTerritoryStaticSegment,
  parsePublicTerritoryPath,
} from "@/core/routing/utils/publicTerritoryPath";
import { resolvePublicTerritoryFallback } from "@/core/routing/utils/publicTerritoryFallbacks";

function cityLabelFromSlug(value?: string): string {
  if (!value) return "Cidade";
  return value
    .split("-")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function useCommunitySeoHead(canonicalHref: string, robots: string) {
  useLayoutEffect(() => {
    const canonical =
      document.querySelector<HTMLLinkElement>("link[rel='canonical']") ??
      document.head.appendChild(document.createElement("link"));

    canonical.setAttribute("rel", "canonical");
    canonical.setAttribute("href", canonicalHref);

    const robotsMeta =
      document.querySelector<HTMLMetaElement>("meta[name='robots']") ??
      document.head.appendChild(document.createElement("meta"));

    robotsMeta.setAttribute("name", "robots");
    robotsMeta.setAttribute("content", robots);
  }, [canonicalHref, robots]);
}


function PartialCoverageBanner({
  activeCount,
  totalCount,
}: {
  activeCount: number;
  totalCount: number;
}) {
  return (
    <div className="flex items-center gap-2 border-b border-amber-500/20 bg-amber-500/10 px-4 py-2 text-xs text-amber-700 dark:text-amber-400">
      <AlertTriangle className="h-3.5 w-3.5 flex-shrink-0" />
      <span>
        Cobertura parcial: {activeCount} de {totalCount} bairros disponiveis
        neste modulo.
      </span>
    </div>
  );
}

function UnavailableModuleBanner() {
  return (
    <div className="flex items-center gap-2 border-b border-border bg-muted/60 px-4 py-3 text-xs text-muted-foreground">
      <AlertTriangle className="h-3.5 w-3.5 flex-shrink-0" />
      <span>Este modulo ainda nao esta disponivel neste territorio.</span>
    </div>
  );
}

function AvailabilityErrorBanner() {
  return (
    <div
      role="alert"
      className="flex items-center gap-2 border-b border-destructive/20 bg-destructive/10 px-4 py-3 text-xs text-destructive"
    >
      <AlertTriangle className="h-3.5 w-3.5 flex-shrink-0" />
      <span>
        Nao foi possivel confirmar a disponibilidade da comunidade neste
        territorio.{" "}
        <button
          type="button"
          className="underline underline-offset-2"
          onClick={() => window.location.reload()}
        >
          Tentar novamente
        </button>
      </span>
    </div>
  );
}

export function CommunityTerritorialShell() {
  const location = useLocation();
  const { resolved, status: territoryStatus } = useResolveTerritoryFromUrl();
  const scopeLoading = territoryStatus === "idle" || territoryStatus === "loading";
  const params = useParams<{
    state?: string;
    city?: string;
    territorySlug?: string;
    district?: string;
    groupSlugOrDistrict?: string;
  }>();
  const parsedPath = parsePublicTerritoryPath(location.pathname);

  const state = params.state?.trim() || parsedPath.state || "";
  const city = params.city?.trim() || parsedPath.city || "";
  const rawScopedSlug =
    params.territorySlug?.trim() ||
    params.district?.trim() ||
    params.groupSlugOrDistrict?.trim() ||
    parsedPath.territorySlug ||
    "";
  const scopedSlug = isCommunityTerritoryStaticSegment(rawScopedSlug)
    ? ""
    : rawScopedSlug;
  const publicCommunityFallback = useMemo(
    () =>
      scopedSlug
        ? resolvePublicTerritoryFallback({
            state,
            city,
            territorySlug: scopedSlug,
          })
        : resolvePublicTerritoryFallback({
            state,
            city,
          }),
    [city, scopedSlug, state],
  );
  const effectiveResolved = resolved ?? publicCommunityFallback;
  const hasInvalidRouteParams = !state || !city;
  const hasInvalidCommunityRoute = hasInvalidRouteParams;
  const territoryBase = scopedSlug
    ? `/${state}/${city}/${scopedSlug}`
    : `/${state}/${city}`;
  const communityBase = hasInvalidRouteParams
    ? `/${MODULE_SLUGS.community}`
    : buildCommunityTerritoryUrl(territoryBase);
  const cityName = cityLabelFromSlug(city);
  const territoryName = resolved
    ? resolved.kind === "group"
      ? resolved.group.name
      : resolved.location.name
    : cityName;
  const effectiveTerritoryName = effectiveResolved
    ? effectiveResolved.kind === "group"
      ? effectiveResolved.group.name
      : effectiveResolved.location.name
    : territoryName;
  const currentModuleKey = ModuleKey.COMMUNITY;
  const groupId =
    effectiveResolved?.kind === "group" ? effectiveResolved.group.id : null;
  const {
    availability,
    active_member_ids,
    result: availabilityResult,
    isLoading: availabilityLoading,
    isError: availabilityError,
  } = useGroupAvailability(groupId, currentModuleKey);

  useEffect(() => {
    if (
      !effectiveResolved ||
      !effectiveTerritoryName ||
      hasInvalidCommunityRoute
    )
      return;

    lastTerritoryStore.set({
      name: effectiveTerritoryName,
      baseUrl: territoryBase,
    });
  }, [
    effectiveResolved,
    effectiveTerritoryName,
    hasInvalidCommunityRoute,
    territoryBase,
  ]);

  const seoPolicy = resolveSeoPolicy(location.pathname);
  const canonicalHref =
    typeof window !== "undefined"
      ? `${window.location.origin}${seoPolicy.canonicalPath}`
      : seoPolicy.canonicalPath;
  useCommunitySeoHead(canonicalHref, seoPolicy.robots);

  if (hasInvalidCommunityRoute) {
    return (
      <>
        <Helmet>
          <link rel="canonical" href={canonicalHref} />
          <meta name="robots" content="noindex, follow" />
        </Helmet>
        <TerritorialNotFound message="A comunidade precisa de estado e cidade validos na URL." />
      </>
    );
  }

  if (scopeLoading) {
    return (
      <PageLoader
        fullScreen
        message="Carregando comunidade..."
        recoveryAfterMs={9000}
        recoveryTitle="A comunidade esta demorando para abrir"
        recoveryDescription="A resolucao territorial pode levar alguns segundos. Recarregue se a pagina nao avancar."
      />
    );
  }

  if (!effectiveResolved) {
    return (
      <>
        <Helmet>
          <link rel="canonical" href={canonicalHref} />
          <meta name="robots" content="noindex, follow" />
        </Helmet>
        <TerritorialNotFound message="Nao foi possivel resolver esta comunidade." />
      </>
    );
  }

  // Grupo sem disponibilidade provada (carga/erro) não afirma 'none'
  // nem entrega outlet com membros vazios: erro e carga são explícitos.
  if (effectiveResolved.kind === "group" && availabilityError) {
    return (
      <>
        <Helmet>
          <link rel="canonical" href={canonicalHref} />
          <meta name="robots" content="noindex, follow" />
        </Helmet>
        <AvailabilityErrorBanner />
      </>
    );
  }
  if (effectiveResolved.kind === "group" && availabilityLoading) {
    return (
      <PageLoader
        fullScreen
        message="Carregando comunidade..."
        recoveryAfterMs={9000}
        recoveryTitle="A comunidade esta demorando para abrir"
        recoveryDescription="A resolucao territorial pode levar alguns segundos. Recarregue se a pagina nao avancar."
      />
    );
  }

  const effectiveAvailability: GroupModuleAvailability =
    effectiveResolved.kind === "group" ? (availability ?? "none") : "full";
  const outletContext: TerritorialLayoutContext = {
    resolved: effectiveResolved,
    baseUrl: territoryBase,
    communityBaseUrl: communityBase,
    groupAvailability: effectiveAvailability,
    activeMemberIds:
      effectiveResolved.kind === "group" ? (active_member_ids ?? []) : [],
  };

  return (
    <>
      <TerritorialSEO resolved={effectiveResolved} baseUrl={territoryBase} />
      <Helmet>
        <link rel="canonical" href={canonicalHref} />
        <meta name="robots" content={seoPolicy.robots} />
      </Helmet>

      <div
        className="min-h-[100dvh] overflow-x-hidden"
        data-community-territorial-shell="canonical"
      >
        {effectiveResolved.kind === "group" && currentModuleKey ? (
          <>
            {effectiveAvailability === "partial" && availabilityResult ? (
              <PartialCoverageBanner
                activeCount={availabilityResult.active_module_members}
                totalCount={availabilityResult.total_active_members}
              />
            ) : null}
            {effectiveAvailability === "none" && !availabilityLoading ? (
              <UnavailableModuleBanner />
            ) : null}
          </>
        ) : null}

        <ErrorBoundary>
          <Outlet context={outletContext} />
        </ErrorBoundary>
      </div>
    </>
  );
}
