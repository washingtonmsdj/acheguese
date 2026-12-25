import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import {
  getActiveMapLayerProviderIds,
} from "@/app/config/mapLayerProviderScope";
import { isPlatformCapabilityEnabled } from "@/shared/config/lifecycleRegistry";
import MapaPageV4, {
  type MapaPageV4Props,
} from "@/core/maps/pages/MapaPageV4";
import {
  loadMapLayerProvider,
} from "@/core/maps/providers/registry";
import type {
  MapLayerProviderRuntime,
} from "@/core/maps/providers/types";
import { PublicModuleFrame } from "@/app/components/territorial";
import { useLaunchTerritory } from "@/core/routing/hooks/useLaunchTerritory";
import { ModulePageLoader } from "@/shared/components/loading/PageLoader";
import { SEO } from "@/shared/components/seo/SEO";
import {
  APP_MODULE_SLUGS,
  buildAppModulePath,
} from "@/shared/config/moduleSlugs";

async function loadActiveProviders(
  providerIds: ReturnType<typeof getActiveMapLayerProviderIds>,
): Promise<MapLayerProviderRuntime[]> {
  return Promise.all(
    providerIds.map((providerId) => loadMapLayerProvider(providerId)),
  );
}

export default function MapaPage({
  embedded = false,
  ...props
}: MapaPageV4Props & { embedded?: boolean }) {
  const [searchParams] = useSearchParams();
  // Um ponto na URL (?lat=&lng=) manda no mapa; sem ele, abre no território
  // que está no ar, e não na cidade inteira.
  const launchTerritory = useLaunchTerritory({
    enabled: !embedded && !props.resolved && !searchParams.has("lat"),
  });
  const providerIds = getActiveMapLayerProviderIds();
  const providerKey = providerIds.join(",");

  const { data: providers = [], isLoading } = useQuery({
    queryKey: ["map", "active-layer-providers", providerKey],
    queryFn: () => loadActiveProviders(providerIds),
    enabled: providerIds.length > 0,
    staleTime: Number.POSITIVE_INFINITY,
  });

  // O <SEO> deste wrapper e o head da rota standalone /mapa. Embutido no
  // portal territorial (TerritoryPortalPage), o dono do head e o
  // TerritorialSEO do layout: emitir aqui sobrescrevia titulo e
  // canonical da superficie territorial com os da rota standalone
  // (provado em runtime, SEO onda 27). Mesmo contrato `embedded` da
  // BuscaPage.
  const head = embedded ? null : (
    <SEO
      title="Mapa"
      description="Veja empresas, serviços e pontos do seu bairro no mapa."
      url={buildAppModulePath(APP_MODULE_SLUGS.map)}
    />
  );

  const frame = (content: ReactNode) =>
    embedded ? content : <PublicModuleFrame view="map">{content}</PublicModuleFrame>;

  if ((providerIds.length > 0 && isLoading) || launchTerritory.isLoading) {
    return (
      <>
        {head}
        {frame(<ModulePageLoader />)}
      </>
    );
  }

  return (
    <>
      {head}
      {frame(
        <MapaPageV4
          {...props}
          resolved={props.resolved ?? launchTerritory.resolved}
          providers={providers}
          nearbyEnabled={isPlatformCapabilityEnabled("nearby")}
        />,
      )}
    </>
  );
}
