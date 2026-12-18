import { useQuery } from "@tanstack/react-query";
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

  if (providerIds.length > 0 && isLoading) {
    return (
      <>
        {head}
        <ModulePageLoader />
      </>
    );
  }

  return (
    <>
      {head}
      <MapaPageV4
        {...props}
        providers={providers}
        nearbyEnabled={isPlatformCapabilityEnabled("nearby")}
      />
    </>
  );
}
