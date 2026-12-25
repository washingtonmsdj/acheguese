/* eslint-disable react-refresh/only-export-components */
/**
 * TerritorialLayout
 *
 * Base layout for territorial routes. It resolves the URL territory, exposes
 * the resolved identity to child routes, and fails explicitly when resolution
 * cannot be completed. No synthetic context is created at runtime.
 */

import { useEffect, type ComponentType, type ReactNode } from "react";
import { Outlet, useLocation, useOutletContext, useParams } from "react-router-dom";
import {
  NoticeLoading,
  NoticePage,
} from "@/shared/components/states/NoticePage";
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

function CoverageNotice({ children }: { children: ReactNode }) {
  return (
    <p
      role="status"
      className="mb-0 border-b border-territory-border bg-territory-raised px-4 py-2 text-sm text-territory-muted-strong"
    >
      {children}
    </p>
  );
}

const UNAVAILABLE_MODULE_COPY =
  "Esta parte ainda não está disponível neste território.";

function AvailabilityErrorBanner() {
  return (
    <div
      role="alert"
      className="border-b border-territory-border px-4 py-3 text-territory-error"
    >
      Não foi possível confirmar se esta parte está disponível neste território.{" "}
      <button
        type="button"
        className="font-semibold underline underline-offset-2"
        onClick={() => window.location.reload()}
      >
        Tentar novamente
      </button>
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
  const territoryName = resolved ? (resolved.kind === "group" ? resolved.group.name : resolved.location.name) : "";

  useEffect(() => {
    if ((status === "resolved_location" || status === "resolved_group") && territoryName && baseUrl && !isEntityDetailRoute(pathname)) {
      lastTerritoryStore.set({ name: territoryName, baseUrl });
    }
  }, [status, territoryName, baseUrl, pathname]);

  if (status === "idle" || status === "loading") {
    return <NoticeLoading label="Carregando território…" />;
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
      <NoticePage
        title="Este território está pausado"
        primary={{ label: "Voltar para o início", to: "/" }}
      >
        {error ?? "Este território não está disponível no momento."}
      </NoticePage>
    );
  }

  if (status === "restricted") {
    return (
      <NoticePage
        title="Território indisponível"
        primary={
          state && city
            ? { label: "Ver a cidade", to: `/${state}/${city}` }
            : { label: "Voltar para o início", to: "/" }
        }
      >
        {error ?? "Este território não está disponível para navegação pública no momento."}
      </NoticePage>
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
    return <NoticeLoading label="Carregando território…" />;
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
        <AvailabilityErrorBanner />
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
        <NoticePage
          title="Ainda não chegou aqui"
          primary={{ label: `Ver ${territoryName}`, to: baseUrl }}
        >
          {UNAVAILABLE_MODULE_COPY}
        </NoticePage>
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
            <CoverageNotice>
              {availabilityResult.active_module_members} de{" "}
              {availabilityResult.total_active_members} bairros já fazem parte.
            </CoverageNotice>
          )}
          {effectiveAvailability === "none" && !availabilityLoading && (
            <CoverageNotice>{UNAVAILABLE_MODULE_COPY}</CoverageNotice>
          )}
        </>
      )}

      <ErrorBoundary>
        <Outlet context={outletContext} />
      </ErrorBoundary>
    </>
  );
}
