import {
  hasSearchProvider,
  SEARCH_PROVIDER_BUCKET_ORDER,
} from "@/core/search/providers/searchProviders";
import type { SearchBucket } from "@/core/search/contracts";
import {
  isPlatformCapabilityEnabled,
  isProductModuleEnabled,
} from "@/shared/config/lifecycleRegistry";
import type { ProductModuleKey } from "@/shared/config/productModuleRegistry";

const PROVIDER_PRODUCT_MODULE: Record<SearchBucket, ProductModuleKey> = {
  communities: "community",
  businesses: "business",
  professionals: "services",
  opportunities: "jobs",
  classifieds: "classifieds",
  events: "events",
  posts: "community",
};

function getProviderProductModule(bucket: SearchBucket): ProductModuleKey {
  switch (bucket) {
    case "communities":
      return PROVIDER_PRODUCT_MODULE.communities;
    case "businesses":
      return PROVIDER_PRODUCT_MODULE.businesses;
    case "professionals":
      return PROVIDER_PRODUCT_MODULE.professionals;
    case "opportunities":
      return PROVIDER_PRODUCT_MODULE.opportunities;
    case "classifieds":
      return PROVIDER_PRODUCT_MODULE.classifieds;
    case "events":
      return PROVIDER_PRODUCT_MODULE.events;
    case "posts":
      return PROVIDER_PRODUCT_MODULE.posts;
  }
}

// Buckets cujo provider gera link para rota inexistente. "events" esta
// ativo pela agenda estatica do portal (/agenda), mas o provider le a
// tabela events e aponta para /eventos/detalhe/:id, que nao tem rota;
// a agenda nao e um catalogo buscavel. Fora da busca ate existir detalhe
// publico (decisao de ativar o modulo e do dono; registry intocado).
const BUCKETS_WITHOUT_PUBLIC_DETAIL_ROUTE: ReadonlySet<SearchBucket> =
  new Set(["events"]);

export function getActiveSearchProviderBuckets(): SearchBucket[] {
  if (!isPlatformCapabilityEnabled("search")) return [];

  return SEARCH_PROVIDER_BUCKET_ORDER.filter((bucket) => {
    if (BUCKETS_WITHOUT_PUBLIC_DETAIL_ROUTE.has(bucket)) return false;
    const productModule = getProviderProductModule(bucket);
    return (
      isProductModuleEnabled(productModule) &&
      hasSearchProvider(bucket)
    );
  });
}
