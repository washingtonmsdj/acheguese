import { getActiveNearbyProviderIds } from "@/app/config/nearbyProviderScope";
import { PublicModuleFrame } from "@/app/components/territorial";
import NearbyExperiencePage from "@/core/nearby/pages/NearbyPage";
import { SEO } from "@/shared/components/seo/SEO";
import {
  APP_MODULE_SLUGS,
  buildAppModulePath,
} from "@/shared/config/moduleSlugs";

export default function NearbyPage({
  embedded = false,
}: { embedded?: boolean } = {}) {
  return (
    <>
      {/* O <SEO> deste wrapper e o head da rota standalone
          /perto-de-mim. Embutido no portal territorial
          (TerritoryPortalPage), o dono do head e o TerritorialSEO do
          layout: emitir aqui sobrescrevia titulo e canonical da
          superficie territorial com os da rota standalone (provado em
          runtime, SEO onda 27). Mesmo contrato `embedded` da
          BuscaPage. */}
      {embedded ? null : (
        <SEO
          title="Perto de mim"
          description="Descubra empresas e serviços perto de você, no seu bairro."
          url={buildAppModulePath(APP_MODULE_SLUGS.nearby)}
        />
      )}
      {embedded ? (
        <NearbyExperiencePage providerIds={getActiveNearbyProviderIds()} />
      ) : (
        <PublicModuleFrame view="nearby">
          <NearbyExperiencePage providerIds={getActiveNearbyProviderIds()} />
        </PublicModuleFrame>
      )}
    </>
  );
}
