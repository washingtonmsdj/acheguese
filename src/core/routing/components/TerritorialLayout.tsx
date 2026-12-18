/* eslint-disable react-refresh/only-export-components */
/**
 * TerritorialLayout
 *
 * Base layout for territorial routes. It resolves the URL territory, exposes
 * the resolved identity to child routes, and fails explicitly when resolution
 * cannot be completed. No synthetic context is created at runtime.
 */

import { useEffect, type ComponentType } from "react";
import { AlertTriangle, Loader2 } from "lucide-react";
import { Link, Outlet, useLocation, useOutletContext, useParams } from "react-router-dom";
import { ErrorBoundary } from "@/shared/components/errors/ErrorBoundary";
import { useGroupSurfaceAvailability } from "@/core/territorial/hooks/useGroupSurfaceAvailability";
import type { GroupModuleAvailability } from "@/core/territorial/types";
import { ModuleKey } from "@/core/rollout/types";
import { lastTerritoryStore } from "../stores/LastTerritoryStore";
import { TerritorialFallbackSEO, TerritorialSEO } from "../seo/TerritorialSEO";
import { useResolveTerritoryFromUrl } from "../hooks/useResolveTerritoryFromUrl";
import type { ResolvedTerritory } from "../hooks/useResolveTerritoryFromUrl";
import {
  MODULE_SLUGS,
  buildCommunityTerritoryUrl,
  buildGroupBaseUrl,
  isEntityDetailRoute,
} from "../utils/territoryUrls";
import { territorialTransientOwnsMainLandmark } from "../utils/territoryVivoShell";
import { TerritorialNotFound } from "./TerritorialNotFound";
import { TerritoryComingSoon } from "./TerritoryComingSoon";
import { TerritoryCityEntry } from "./TerritoryCityEntry";
import { LAUNCH_URLS } from "../config/territory";
import { resolveLaunchTerritoryAccess } from "../config/launchTerritoryScope";
import {
  LAUNCH_COMMUNITY_ARTICLE,
  LAUNCH_COMMUNITY_MEMBER_LABELS,
  LAUNCH_COMMUNITY_NAME,
} from "../utils/publicTerritoryFallbacks";
import { getRecordValue } from "@/shared/utils/recordLookup";
import { getAppModuleSlugFromPath } from "@/shared/config/moduleSlugs";

export type TerritorialLayoutContext = {
  resolved: ResolvedTerritory;
  baseUrl: string;
  communityBaseUrl: string;
  groupAvailability: GroupModuleAvailability;
  activeMemberIds: string[];
};

export function useTerritorialContext() {
  return useOutletContext<TerritorialLayoutContext>();
}

export function useTerritorialContextOptional() {
  return useOutletContext<TerritorialLayoutContext | null>() ?? null;
}

const SLUG_TO_MODULE_KEY: Record<string, ModuleKey> = {
  [MODULE_SLUGS.community]: ModuleKey.COMMUNITY,
  [MODULE_SLUGS.business]: ModuleKey.BUSINESS,
  [MODULE_SLUGS.education]: ModuleKey.BUSINESS,
  [MODULE_SLUGS.services]: ModuleKey.SERVICES,
  [MODULE_SLUGS.classifieds]: ModuleKey.CLASSIFIEDS,
  [MODULE_SLUGS.mobility]: ModuleKey.MOBILITY,
  [MODULE_SLUGS.gastronomy]: ModuleKey.GASTRONOMY,
  [MODULE_SLUGS.events]: ModuleKey.EVENTS,
  [MODULE_SLUGS.jobs]: ModuleKey.JOBS,
};

function resolveModuleKeysFromSlug(
  slug: string,
  moduleKeysBySlug?: Readonly<Record<string, readonly ModuleKey[]>>,
): readonly ModuleKey[] {
  if (
    moduleKeysBySlug &&
    Object.prototype.hasOwnProperty.call(moduleKeysBySlug, slug)
  ) {
    return moduleKeysBySlug[slug] ?? [];
  }

  const moduleKey = getRecordValue(SLUG_TO_MODULE_KEY, slug) ?? null;
  return moduleKey ? [moduleKey] : [];
}

function PartialCoverageBanner({ activeCount, totalCount }: { activeCount: number; totalCount: number }) {
  return (
    <div className="flex items-center gap-2 px-4 py-2 bg-amber-500/10 border-b border-amber-500/20 text-xs text-amber-700 dark:text-amber-400">
      <AlertTriangle className="h-3.5 w-3.5 flex-shrink-0" />
      <span>
        Cobertura parcial: {activeCount} de {totalCount} bairros disponíveis neste módulo.
      </span>
    </div>
  );
}

function AvailabilityErrorBanner() {
  return (
    <div
      role="alert"
      className="flex items-center gap-2 px-4 py-3 bg-destructive/10 border-b border-destructive/20 text-xs text-destructive"
    >
      <AlertTriangle className="h-3.5 w-3.5 flex-shrink-0" />
      <span>
        Não foi possível confirmar a disponibilidade deste módulo neste
        território.{" "}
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

function UnavailableModuleBanner() {
  return (
    <div className="flex items-center gap-2 px-4 py-3 bg-muted/60 border-b border-border text-xs text-muted-foreground">
      <AlertTriangle className="h-3.5 w-3.5 flex-shrink-0" />
      <span>Este módulo ainda não está disponível neste território.</span>
    </div>
  );
}

function resolveBaseUrl(
  resolved: ResolvedTerritory | null | undefined,
  params: { state?: string; city?: string; slug?: string },
) {
  if (!resolved) {
    return params.slug ? `/${params.state}/${params.city}/${params.slug}` : `/${params.state}/${params.city}`;
  }

  if (resolved.kind === "group") {
    const firstMember = resolved.group.members.at(0);
    if (!firstMember?.geographic_path) {
      return `/${params.state}/${params.city}/${resolved.group.slug}`;
    }

    const [country, state, city] = firstMember.geographic_path.split("/").filter(Boolean);
    if (!country || !state || !city) {
      return `/${params.state}/${params.city}/${resolved.group.slug}`;
    }

    return buildGroupBaseUrl(resolved.group, `/${country}/${state}/${city}`);
  }

  const parts = resolved.location.geographic_path.split("/").filter(Boolean);
  return `/${parts.slice(1).join("/")}`;
}

function TerritoryStatusMessage({
  title,
  message,
  showCityButton,
  state,
  city,
  ownsMainLandmark,
}: {
  title: string;
  message: string;
  showCityButton?: boolean;
  state?: string;
  city?: string;
  ownsMainLandmark: boolean;
}) {
  const StatusElement = ownsMainLandmark ? "main" : "div";
  return (
    <StatusElement className="min-h-screen flex flex-col items-center justify-center gap-4 p-8 text-center">
      <div className="bg-amber-500/10 border border-amber-500/20 rounded-full p-4">
        <AlertTriangle className="h-12 w-12 text-amber-600 dark:text-amber-500" />
      </div>
      <div className="space-y-2 max-w-md">
        <p className="text-xl font-semibold text-foreground">{title}</p>
        <p className="text-sm text-muted-foreground leading-relaxed">{message}</p>
      </div>
      <div className="mt-4 flex w-full max-w-sm flex-col gap-3 sm:max-w-none sm:flex-row sm:justify-center">
        <button
          onClick={() => window.history.back()}
          className="w-full rounded-lg border border-border px-4 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground sm:w-auto"
        >
          Voltar
        </button>
        {showCityButton && state && city && (
          <Link
            to={`/${state}/${city}`}
            className="w-full rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 sm:w-auto"
          >
            Ver cidade
          </Link>
        )}
      </div>
    </StatusElement>
  );
}

interface TerritorialLayoutProps {
  NotFoundComponent?: ComponentType;
  moduleKeysBySlug?: Readonly<Record<string, readonly ModuleKey[]>>;
  preserveOutletDuringModuleLoading?: boolean;
}

export function TerritorialLayout({
  NotFoundComponent,
  moduleKeysBySlug,
  preserveOutletDuringModuleLoading = false,
}: TerritorialLayoutProps = {}) {
  const { status, resolved, error } = useResolveTerritoryFromUrl();
  const { pathname } = useLocation();
  const params = useParams<{
    state?: string;
    city?: string;
    territorySlug?: string;
  }>();

  const state = params.state;
  const city = params.city;
  const slug = params.territorySlug;
  const currentModuleSlug = getAppModuleSlugFromPath(pathname) ?? "";
  const currentModuleKeys = resolveModuleKeysFromSlug(
    currentModuleSlug,
    moduleKeysBySlug,
  );
  const hasTerritorialRollout = currentModuleKeys.length > 0;
  const groupId = resolved?.kind === "group" ? resolved.group.id : null;
  const { availability, active_member_ids, result: availabilityResult, isLoading: availabilityLoading, isError: availabilityError } =
    useGroupSurfaceAvailability(groupId, currentModuleKeys);
  const baseUrl = resolveBaseUrl(resolved, { state, city, slug });
  // Shell TerritoryVivo/portal nao declara marco: o transitorio declara.
  // Na rota bare o wrapper ja e <main>, entao aqui continua <div>.
  const transientOwnsMainLandmark =
    territorialTransientOwnsMainLandmark(pathname);
  const TransientElement = transientOwnsMainLandmark ? "main" : "div";
  const territoryName = resolved ? (resolved.kind === "group" ? resolved.group.name : resolved.location.name) : "";

  useEffect(() => {
    if ((status === "resolved_location" || status === "resolved_group") && territoryName && baseUrl && !isEntityDetailRoute(pathname)) {
      lastTerritoryStore.set({ name: territoryName, baseUrl });
    }
  }, [status, territoryName, baseUrl, pathname]);

  if (status === "idle" || status === "loading") {
    return (
      <TransientElement className="min-h-screen flex items-center justify-center">
        <div role="status" className="text-center">
          <Loader2
            className="h-8 w-8 animate-spin text-primary"
            aria-hidden="true"
          />
          <span className="sr-only">Carregando território…</span>
        </div>
      </TransientElement>
    );
  }

  if (status === "not_found") {
    return NotFoundComponent ? (
      <NotFoundComponent />
    ) : (
      <TerritorialNotFound message={error ?? undefined} />
    );
  }

  if (status === "inactive") {
    return (
      <TerritoryStatusMessage
        ownsMainLandmark={transientOwnsMainLandmark}
        title="Território inativo"
        message={error ?? "Este território não está disponível no momento."}
      />
    );
  }

  if (status === "restricted") {
    return (
      <TerritoryStatusMessage
        ownsMainLandmark={transientOwnsMainLandmark}
        title="Território indisponível"
        message={error ?? "Este território não está disponível para navegação pública no momento."}
        showCityButton
        state={state}
        city={city}
      />
    );
  }

  if (status === "error" || !resolved) {
    return NotFoundComponent ? (
      <NotFoundComponent />
    ) : (
      <TerritorialNotFound message={error ?? "Não foi possível resolver este território."} />
    );
  }

  // Recorte de lançamento. Só o Complexo e seus bairros oficiais são portal;
  // a cidade é apenas entrada e o resto ainda não foi integrado.
  const launchAccess = resolveLaunchTerritoryAccess(resolved);
  const launchCommunityPath = LAUNCH_URLS.portal;

  if (launchAccess === "city-entry") {
    return (
      <>
        {/* A entrada da cidade e indexavel (esta no sitemap) e emite so o
            titulo; o canonical e o robots vem da policy SSOT, como nas
            demais superficies territoriais. */}
        <TerritorialFallbackSEO pathname={pathname} />
        <TerritoryCityEntry
          cityName={territoryName}
          communityName={LAUNCH_COMMUNITY_NAME}
          communityArticle={LAUNCH_COMMUNITY_ARTICLE}
          communityPath={launchCommunityPath}
          memberLabels={LAUNCH_COMMUNITY_MEMBER_LABELS}
        />
      </>
    );
  }

  if (launchAccess === "not-integrated") {
    return (
      <TerritoryComingSoon
        territoryName={territoryName}
        communityName={LAUNCH_COMMUNITY_NAME}
        communityArticle={LAUNCH_COMMUNITY_ARTICLE}
        communityPath={launchCommunityPath}
      />
    );
  }

  if (
    resolved.kind === "group" &&
    hasTerritorialRollout &&
    availabilityLoading &&
    !preserveOutletDuringModuleLoading
  ) {
    return (
      <TransientElement className="min-h-screen flex items-center justify-center">
        <div role="status" className="text-center">
          <Loader2
            className="h-8 w-8 animate-spin text-primary"
            aria-hidden="true"
          />
          <span className="sr-only">Carregando território…</span>
        </div>
      </TransientElement>
    );
  }

  if (
    resolved.kind === "group" &&
    hasTerritorialRollout &&
    availabilityError &&
    !availabilityLoading
  ) {
    return (
      <>
        <TerritorialSEO resolved={resolved} baseUrl={baseUrl} />
        <TransientElement>
          <AvailabilityErrorBanner />
        </TransientElement>
      </>
    );
  }

  const isPreservingModuleOutlet =
    preserveOutletDuringModuleLoading && availabilityLoading;
  // Sem módulo dono (portal) não há restrição a afirmar; com rollout,
  // carga/erro já foram interceptados acima e availability é provada.
  const effectiveAvailability: GroupModuleAvailability =
    resolved.kind === "group" && hasTerritorialRollout
      ? isPreservingModuleOutlet
        ? "full"
        : (availability ?? "none")
      : "full";

  if (
    resolved.kind === "group" &&
    hasTerritorialRollout &&
    effectiveAvailability === "none"
  ) {
    return (
      <>
        <TerritorialSEO resolved={resolved} baseUrl={baseUrl} />
        <TransientElement>
          <UnavailableModuleBanner />
        </TransientElement>
      </>
    );
  }

  // The base portal is a cross-module overview and has no module-specific
  // rollout key. In that case use the active members of the resolved group;
  // an empty module-key set would otherwise disable every business query.
  const defaultActiveGroupMemberIds =
    resolved.kind === "group"
      ? resolved.group.members
          .filter((member) => member.status === "active")
          .map((member) => member.id)
      : [];
  const outletActiveMemberIds =
    resolved.kind === "group"
      ? hasTerritorialRollout
        ? active_member_ids ?? resolved.group.members.map((member) => member.id)
        : defaultActiveGroupMemberIds
      : [];

  const outletContext: TerritorialLayoutContext = {
    resolved,
    baseUrl,
    communityBaseUrl: buildCommunityTerritoryUrl(baseUrl),
    groupAvailability: effectiveAvailability,
    activeMemberIds: outletActiveMemberIds,
  };

  return (
    <>
      <TerritorialSEO resolved={resolved} baseUrl={baseUrl} />

      {resolved.kind === "group" && hasTerritorialRollout && (
        <>
          {effectiveAvailability === "partial" && availabilityResult && (
            <PartialCoverageBanner
              activeCount={availabilityResult.active_module_members}
              totalCount={availabilityResult.total_active_members}
            />
          )}
          {effectiveAvailability === "none" && !availabilityLoading && <UnavailableModuleBanner />}
        </>
      )}

      <ErrorBoundary>
        <Outlet context={outletContext} />
      </ErrorBoundary>
    </>
  );
}
