import { BusinessUrlService } from "@/core/business/services/BusinessUrlService";
import {
  BUSINESS_PREMIUM_ROUTE_CHILD_SEGMENTS,
  buildBusinessPremiumRoute,
} from "@/core/business/utils/businessPublicUrls";

export interface PremiumBusinessTerritoryRoute {
  readonly state: string;
  readonly city: string;
  readonly territorySlug: string;
  readonly businessSlug: string;
}

export interface PremiumBusinessSiteResolution {
  readonly premiumSlug: string;
  readonly profileId: string;
  readonly canonicalBusinessUrl: string;
  readonly territoryRoute: PremiumBusinessTerritoryRoute;
}

export interface PremiumBusinessSiteRoutes {
  readonly home: string;
  readonly menu: string;
  readonly cart: string;
  readonly checkout: string;
  product: (productSlug: string) => string;
}

function parseTerritoryPath(geographicPath: string): Omit<PremiumBusinessTerritoryRoute, "businessSlug"> | null {
  const parts = geographicPath.split("/").filter(Boolean);
  if (parts.length !== 4) {
    return null;
  }

  return {
    state: parts[1],
    city: parts[2],
    territorySlug: parts[3],
  };
}

export class PremiumBusinessSiteResolver {
  static async resolve(slug: string): Promise<PremiumBusinessSiteResolution | null> {
    const explicitPremiumContext = await BusinessUrlService.resolveByPremiumSlug(slug);
    const context =
      explicitPremiumContext ??
      (await BusinessUrlService.resolveBySlug(slug));

    if (!context?.is_premium) {
      return null;
    }

    const territory = parseTerritoryPath(context.geographic_path);
    if (!territory) {
      // Empresa premium existe, mas o territorio gravado esta
      // malformado: isso e erro de dados, nao link inexistente.
      // null aqui viraria /404 falso. Erros de consulta ja
      // propagam de BusinessUrlService (throw), nunca null.
      throw new Error(
        "Não foi possível carregar a empresa premium.",
      );
    }

    return {
      premiumSlug: slug,
      profileId: context.id,
      canonicalBusinessUrl: BusinessUrlService.getCanonicalUrl(context),
      territoryRoute: {
        ...territory,
        businessSlug: context.slug,
      },
    };
  }

  static buildRoutes(premiumSlug: string): PremiumBusinessSiteRoutes {
    const base = buildBusinessPremiumRoute(premiumSlug);
    return {
      home: base,
      menu: buildBusinessPremiumRoute(premiumSlug, [BUSINESS_PREMIUM_ROUTE_CHILD_SEGMENTS.menu]),
      cart: buildBusinessPremiumRoute(premiumSlug, [BUSINESS_PREMIUM_ROUTE_CHILD_SEGMENTS.cart]),
      checkout: buildBusinessPremiumRoute(premiumSlug, [
        BUSINESS_PREMIUM_ROUTE_CHILD_SEGMENTS.checkout,
      ]),
      product: (productSlug: string) =>
        buildBusinessPremiumRoute(premiumSlug, [
          BUSINESS_PREMIUM_ROUTE_CHILD_SEGMENTS.product,
          productSlug,
        ]),
    };
  }
}
