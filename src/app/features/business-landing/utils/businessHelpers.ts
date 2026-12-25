/**
 * Business Helpers
 * 
 * Funções utilitárias para manipulação de dados de empresas
 */

import { BusinessUrlService } from "@/core/business/services/BusinessUrlService";
import { isServiceModeSelected } from "@/core/business/constants/serviceModes";
import { buildWhatsAppUrl } from "@/shared/utils/contactLinks";
import type { Business } from "../sections/types";
import { matchesBusinessLandingSearch } from "./businessSearch";

/**
 * Gera URL canônica para uma empresa.
 *
 * Sem slug + geographic_path não existe destino da entidade: retorna null
 * em vez de apontar o card da empresa para a lista genérica (destino
 * fingido). Quem chama decide: card não-clicável, marcador sem URL ou
 * erro honesto no clique.
 */
export function getBusinessUrl(
  business: Business,
  canonicalUrl?: (ctx: {
    id: string;
    slug: string;
    is_premium?: boolean;
    geographic_path: string;
  }) => string,
): string | null {
  if (!business.slug || !business.geographic_path) {
    return null;
  }

  const ctx = {
    id: business.id,
    slug: business.slug,
    is_premium: business.is_premium || false,
    geographic_path: business.geographic_path,
  };

  return canonicalUrl ? canonicalUrl(ctx) : BusinessUrlService.getCanonicalUrl(ctx);
}

/**
 * Busca da listagem pública: delega ao SSOT da landing
 * (`matchesBusinessLandingSearch`, sobre `matchesNearbySearch`) — uma
 * implementação só para acento/caixa, multi-termo e haystack completo
 * (território, subcategoria, especialidades, tags).
 */
export function matchesBusinessSearch(
  business: Business,
  query: string,
): boolean {
  return matchesBusinessLandingSearch(business, query);
}

export function applyBusinessFilterSet(
  businesses: readonly Business[],
  activeFilters: readonly string[],
): Business[] {
  return businesses.filter((business) => {
    if (activeFilters.includes("open_now") && business.isOpen !== true) return false;
    if (activeFilters.includes("verified") && !business.is_verified) return false;
    // Contagem não provada (NaN/Infinity) não é recomendação: `NaN <= 0`
    // é falso e deixava a empresa passar no filtro "Recomendadas".
    if (
      activeFilters.includes("recommended") &&
      !(Number.isFinite(business.neighborRecs) && business.neighborRecs > 0)
    ) {
      return false;
    }
    if (activeFilters.includes("whatsapp") && !buildWhatsAppUrl(business.whatsapp)) {
      return false;
    }
    // "Entrega no bairro" só com prova canônica (flag ou modo delivery do
    // catálogo): substring fazia "sem delivery" passar e "domicilio"
    // (profissional vai ao cliente) contar como entrega de mercadoria.
    if (
      activeFilters.includes("delivery") &&
      !business.hasDelivery &&
      !isServiceModeSelected(business.modos_atendimento ?? [], "delivery")
    ) {
      return false;
    }

    return true;
  });
}
