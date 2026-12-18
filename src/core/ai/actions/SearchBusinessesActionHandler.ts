import { extractErrorMessage } from "@/shared/utils/friendlyError";
import { BusinessService } from "@/core/business/services/BusinessService";
import { BusinessUrlService } from "@/core/business/services/BusinessUrlService";
import type { Business } from "@/core/business/types/Business";
import { BusinessHoursService } from "@/core/business/BusinessHoursService";
import { isOpenNow } from "@/core/business/utils/openingHoursHelpers";
import { spatialSearchService, type SpatialSearchResult } from "@/core/geospatial";
import { PUBLIC_READ_LIMITS } from "@/shared/config/publicReadLimits";
import { logger } from "@/shared/utils/logger";
import { resolveBusinessCategoryId } from "@/shared/taxonomy/businessCategories";
import type {
  AIActionContext,
  AIActionHandlerResult,
  AIActionResultItem,
  AIIntent,
} from "../domain/types";
import type { IActionHandler } from "./IActionHandler";

type BusinessByIdResult = Awaited<ReturnType<typeof BusinessService.getBusinessesByIds>>[number];

function hasValidCoordinates(
  coordinates: AIActionContext["coordinates"],
): boolean {
  return Boolean(
    coordinates &&
      Number.isFinite(coordinates.latitude) &&
      Number.isFinite(coordinates.longitude) &&
      Math.abs(coordinates.latitude) <= 90 &&
      Math.abs(coordinates.longitude) <= 180,
  );
}

/** Nearest matches shown from the spatial pool; excess is signalled, not hidden. */
const SPATIAL_DISPLAY_LIMIT = 30;

/** Caixa e acento não decidem match: normalizedQuery já vem sem acento (301B). */
function foldSearchText(text: string): string {
  return text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

async function businessUrlFromContext(input: {
  id: string;
  slug?: string;
  is_premium?: boolean;
  geographic_path?: string | null;
}): Promise<string | undefined> {
  if (!input.slug || !input.geographic_path) return undefined;

  try {
    const urlContext = {
      id: input.id,
      slug: input.slug,
      is_premium: input.is_premium,
      geographic_path: input.geographic_path,
    };

    return BusinessUrlService.getCanonicalUrl(urlContext);
  } catch (error) {
    logger.warn("[AI] Business URL unavailable for search result", {
      businessId: input.id,
      error: extractErrorMessage(error),
    });
    return undefined;
  }
}

async function toBusinessResult(
  business: Business | BusinessByIdResult,
  distanceMeters?: number,
): Promise<AIActionResultItem> {
  const isFullBusiness = "profile_id" in business;
  const id = isFullBusiness ? business.profile_id : business.id;
  const title = business.name;
  const badges = [
    business.is_premium ? "premium" : null,
    (isFullBusiness ? business.is_verified : business.verified) ? "verificada" : null,
    isFullBusiness && business.tem_delivery ? "delivery" : null,
    typeof distanceMeters === "number" ? `${(distanceMeters / 1000).toFixed(1)} km` : null,
  ].filter((item): item is string => Boolean(item));

  const url = await businessUrlFromContext({
    id,
    slug: business.slug,
    is_premium: business.is_premium,
    geographic_path: business.geographic_path,
  });

  return {
    id,
    kind: "business",
    title,
    subtitle: business.category,
    description: business.description,
    imageUrl: isFullBusiness ? business.logo_url : business.logo,
    url,
    rating: business.rating,
    distanceMeters,
    badges,
  };
}

/**
 * Escopo territorial do caminho espacial, derivado do `territoryFilter`
 * (SSOT): `location` -> [id], `group` -> todos os ids (cidade + bairros),
 * `none` -> sem escopo. Sem filtro, `locationId` é o escopo.
 * `group` vazio retorna `null`: sem ids reais o espacial buscaria sem
 * escopo e afirmaria um filtro que não aplicou — falha fechado, o
 * chamador cai no caminho servidor com o mesmo filtro.
 */
function spatialLocationIds(
  context: AIActionContext,
): string[] | undefined | null {
  const filter = context.territoryFilter;
  if (!filter) {
    return context.locationId ? [context.locationId] : undefined;
  }
  switch (filter.scope) {
    case "location":
      return [filter.location_id];
    case "group":
      return filter.location_ids.length > 0
        ? [...filter.location_ids]
        : null;
    case "none":
      return undefined;
  }
}

export class SearchBusinessesActionHandler implements IActionHandler {
  readonly type = "business_search" as const;

  async execute(intent: AIIntent, context: AIActionContext): Promise<AIActionHandlerResult> {
    // Raio explícito (onda 315B) sem coordenadas válidas: o caminho servidor
    // ignora radiusKm e devolveria empresa longe como se estivesse no raio
    // pedido. Falhar fechado (erro != busca sem raio), mesma semântica do
    // handler de serviços (303B); com coordenadas o espacial honra o raio.
    if (intent.filters.radiusKm != null && !hasValidCoordinates(context.coordinates)) {
      throw new Error(
        "Não foi possível aplicar o raio pedido sem a sua localização.",
      );
    }
    const requiresOpenNow = intent.filters.tags?.includes("aberto_agora") ?? false;
    // Filtro honesto (onda 293B): "com delivery" era parseado
    // (filters.delivery/tag) e ignorado — empresa sem delivery voltava
    // como se filtrada. Campo canonico manda; tag e o fallback do Edge.
    const requiresDelivery =
      intent.filters.delivery ??
      (intent.filters.tags?.includes("delivery") ?? false);

    // "Aberto agora"/delivery exigem dado real (horario/tem_delivery);
    // o caminho espacial nao carrega nenhum dos dois.
    if (
      context.coordinates &&
      !requiresOpenNow &&
      !requiresDelivery &&
      spatialLocationIds(context) !== null
    ) {
      const spatial = await this.searchWithSpatial(intent, context);
      // radiusKm explícito é pedido do usuário: espacial autoritativo,
      // vazio no raio não cai na busca sem raio (301B).
      if (spatial.items.length > 0 || intent.filters.radiusKm != null) return spatial;
    }

    // Aberto agora (313B) ou delivery (316B) + raio explicito ("a 2 km"):
    // o espacial e autoritativo para o raio e o servidor para o
    // horario/tem_delivery. Sem a intersecao, o caminho servidor ignorava
    // o raio e devolvia empresa longe como se estivesse dentro dele.
    // Vazio espacial = vazio (sem fallback sem raio) e erro espacial
    // propaga (erro != vazio).
    let distanceById: Map<string, number | undefined> | undefined;
    if (
      (requiresOpenNow || requiresDelivery) &&
      context.coordinates &&
      intent.filters.radiusKm != null
    ) {
      const spatialResults = await spatialSearchService.searchHybrid({
        center: context.coordinates,
        radiusKm: intent.filters.radiusKm,
        entityType: "business",
        // Sem locationIds: o escopo territorial e do filtro servidor abaixo;
        // aqui o espacial responde so pelo raio (sem segunda autoridade).
        limit: 100,
      });
      if (spatialResults.length === 0) return { items: [], truncated: false };
      distanceById = new Map(
        spatialResults.map((item) => [item.id, item.distance_meters]),
      );
    }

    const { businesses, nextPage } = await BusinessService.getBusinessesList({
      searchQuery: intent.normalizedQuery,
      // Idem servicos: categoria livre do provider ("Pizzaria",
      // "Gastronomia") resolve p/ o id canonico ou e omitida, nunca
      // eq impossivel nem "outros" inventado.
      category: resolveBusinessCategoryId(intent.filters.category),
      filter: context.territoryFilter,
      // Pool completo (teto valido da query) antes de filtrar no cliente:
      // cortar no teto de exibicao esconderia matches e afirmaria vazio.
      pageSize: requiresDelivery || requiresOpenNow ? 100 : 20,
      sortBy: "rating",
    });

    const filteredBusinesses = businesses.filter(
      (business) =>
        (!requiresOpenNow ||
          (business.horario_funcionamento &&
            isOpenNow(business.horario_funcionamento))) &&
        (!requiresDelivery || business.tem_delivery),
    );

    const inRadiusBusinesses = distanceById
      ? filteredBusinesses
          .filter((business) => distanceById.has(business.id))
          .sort(
            (left, right) =>
              (distanceById.get(left.id) ?? Number.POSITIVE_INFINITY) -
              (distanceById.get(right.id) ?? Number.POSITIVE_INFINITY),
          )
      : filteredBusinesses;

    const finalBusinesses = requiresOpenNow
      ? await this.excludeTemporarilyClosed(inRadiusBusinesses)
      : inRadiusBusinesses;

    return {
      items: await Promise.all(
        finalBusinesses
          .slice(0, 20)
          .map((business) =>
            toBusinessResult(business, distanceById?.get(business.id)),
          ),
      ),
      // Corte conhecido: pool cheio/nextPage ou filtro sobre pool cortado.
      truncated:
        nextPage != null ||
        businesses.length >= (requiresDelivery || requiresOpenNow ? 100 : 20) ||
        finalBusinesses.length > 20,
    };
  }

  private async excludeTemporarilyClosed(businesses: Business[]): Promise<Business[]> {
    // Sem id verificável não há como provar que não está fechada
    // temporariamente: fora do "aberto agora".
    const verifiable = businesses.filter((business) => Boolean(business.id));
    if (verifiable.length === 0) return verifiable;

    const businessIds = verifiable.map((business) => business.id);

    const { data: closedBusinessIds, error } =
      await BusinessHoursService.listTemporarilyClosedBusinessIds(businessIds);
    if (error || !closedBusinessIds) {
      // Filtro honesto (onda 291B): devolver a lista sem filtrar afirmava
      // "aberto agora" de empresa possivelmente fechada temporariamente.
      // Fail-closed: vazio sinalizado, nunca aberto não comprovado.
      logger.warn(
        "[AI] Temporarily-closed check failed; returning no open-now results",
        { error: error ?? "resposta desconhecida" },
      );
      return [];
    }
    const closedSet = new Set(closedBusinessIds);

    return verifiable.filter((business) => !closedSet.has(business.id));
  }

  private async searchWithSpatial(
    intent: AIIntent,
    context: AIActionContext,
  ): Promise<AIActionHandlerResult> {
    try {
      // Fetch the full candidate pool before filtering: cutting at the
      // display limit first silently dropped matches beyond the nearest
      // businesses and presented the subset as the complete answer.
      const spatialResults = await spatialSearchService.searchHybrid({
        center: context.coordinates!,
        radiusKm: intent.filters.radiusKm ?? 8,
        entityType: "business",
        locationIds: spatialLocationIds(context) ?? undefined,
        limit: PUBLIC_READ_LIMITS.SPATIAL_RPC_MAX,
      });

      const distanceById = new Map(
        spatialResults.map((item: SpatialSearchResult) => [item.id, item.distance_meters]),
      );
      const businesses = await BusinessService.getBusinessesByIds(
        spatialResults.map((item) => item.id),
      );

      // Multi-termo (317B, mesmo contrato do federado 308B): todos os
      // termos precisam aparecer, em qualquer campo. Como frase exata
      // num campo só, "salao de beleza" nunca casava "Salão Beleza
      // Pura"/categoria "beleza" dentro do raio — vazio falso, sem
      // fallback honesto quando o raio é explícito. Termo impesquisável
      // ("%%%") não casa nada: nunca lista tudo.
      const terms = [
        ...new Set(foldSearchText(intent.normalizedQuery).split(/\s+/)),
      ].filter(Boolean);
      // Same category semantics as the server-filtered path (eq, with
      // "todos" meaning no filter; livre resolve p/ o id canônico como
      // na 314B). The spatial RPC has no category parameter, so it must
      // be honoured here instead of returning other categories.
      const category = resolveBusinessCategoryId(intent.filters.category);
      const matches = businesses
        .filter((business) => {
          if (
            category &&
            foldSearchText(business.category) !== foldSearchText(category)
          ) {
            return false;
          }
          if (terms.length === 0) return true;
          const haystack = foldSearchText(
            `${business.name} ${business.category} ${business.description ?? ""}`,
          );
          return terms.every((term) => haystack.includes(term));
        })
        // getBusinessesByIds order is not proximity order; nearest first,
        // unknown distance last.
        .sort((a, b) => {
          const distanceA = distanceById.get(a.id);
          const distanceB = distanceById.get(b.id);
          if (distanceA == null && distanceB == null) return 0;
          if (distanceA == null) return 1;
          if (distanceB == null) return -1;
          return distanceA - distanceB;
        });

      return {
        items: await Promise.all(
          matches
            .slice(0, SPATIAL_DISPLAY_LIMIT)
            .map((business) => toBusinessResult(business, distanceById.get(business.id))),
        ),
        truncated:
          matches.length > SPATIAL_DISPLAY_LIMIT ||
          spatialResults.length >= PUBLIC_READ_LIMITS.SPATIAL_RPC_MAX,
      };
    } catch (error) {
      // Raio explícito: erro espacial != vazio, sem fallback sem raio.
      if (intent.filters.radiusKm != null) throw error;
      logger.warn("[AI] Spatial business search failed; falling back to BusinessService", {
        error: extractErrorMessage(error),
      });
      return { items: [], truncated: false };
    }
  }
}
