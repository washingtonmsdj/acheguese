import { extractErrorMessage } from "@/shared/utils/friendlyError";
import { ProfessionalService } from "@/core/professional";
import { ProfessionalUrlService } from "@/core/professional/services/ProfessionalUrlService";
import { logger } from "@/shared/utils/logger";
import { calculateDistance } from "@/shared/utils/geolocation";
import { resolveProfessionalCategory } from "@/core/professional/categories";
import type { Professional } from "@/core/professional/types";
import type { AIActionContext, AIActionHandlerResult, AIIntent } from "../domain/types";
import type { IActionHandler } from "./IActionHandler";

async function professionalUrl(professional: Professional): Promise<string | undefined> {
  if (!professional.slug) return undefined;

  if (professional.geographic_path) {
    const canonical = ProfessionalUrlService.getCanonicalUrlFromGeographicPath({
      id: professional.profile_id,
      slug: professional.slug,
      geographicPath: professional.geographic_path,
    });
    if (canonical) return canonical;
  }

  try {
    const ctx = professional.professional_data_id
      ? await ProfessionalUrlService.resolveByProfessionalDataId(professional.professional_data_id)
      : await ProfessionalUrlService.resolveById(professional.profile_id);
    return ctx ? ProfessionalUrlService.getCanonicalUrl(ctx) : undefined;
  } catch (error) {
    logger.warn("[AI] Professional URL unavailable for search result", {
      professionalId: professional.profile_id,
      error: extractErrorMessage(error),
    });
    return undefined;
  }
}

export class SearchServicesActionHandler implements IActionHandler {
  readonly type = "service_search" as const;

  async execute(intent: AIIntent, context: AIActionContext): Promise<AIActionHandlerResult> {
    // Raio explícito (onda 303B, residual da 301B): sem coordenadas não há
    // como honrá-lo — falhar fechado em vez de buscar sem raio e afirmar o
    // filtro. Com coordenadas, pool ampliado antes do corte de exibição e
    // ordenação por distância, como no caminho espacial de empresas.
    const radiusKm = intent.filters.radiusKm;
    const coordinates = context.coordinates;
    if (
      radiusKm !== undefined &&
      (!coordinates ||
        !Number.isFinite(coordinates.latitude) ||
        !Number.isFinite(coordinates.longitude))
    ) {
      throw new Error(
        "Não foi possível aplicar o raio pedido sem a sua localização.",
      );
    }
    const spatial =
      radiusKm !== undefined && coordinates
        ? {
            latitude: coordinates.latitude,
            longitude: coordinates.longitude,
            radius_km: radiusKm,
            limit: 100,
          }
        : undefined;

    // Erro != vazio (onda 290B): [] aqui fazia o orquestrador afirmar
    // "Nenhum resultado real encontrado" em falha real da busca de
    // servicos (/buscar), enquanto o handler de empresas propaga e o
    // useAISearch exibe erro. Quem chama decide a degradacao.
    const professionals = await ProfessionalService.getProfessionals({
      search: intent.normalizedQuery,
      // Categoria fora do dominio ("advogado", "Eletricista") viraria
      // eq impossivel em service_category: resolve p/ o id canonico
      // ou omite o filtro e deixa o texto da busca casar (314B).
      category: resolveProfessionalCategory(intent.filters.category),
      territoryFilter: context.territoryFilter,
      sortBy: "rating",
      ...spatial,
    });

    const withDistance = professionals.map((professional) => ({
      professional,
      distanceMeters:
        spatial &&
        Number.isFinite(professional.latitude) &&
        Number.isFinite(professional.longitude)
          ? calculateDistance(
              spatial.latitude,
              spatial.longitude,
              professional.latitude as number,
              professional.longitude as number,
            )
          : undefined,
    }));
    if (spatial) {
      withDistance.sort(
        (left, right) =>
          (left.distanceMeters ?? Number.POSITIVE_INFINITY) -
          (right.distanceMeters ?? Number.POSITIVE_INFINITY),
      );
    }

    return {
      // Onda 292B + 303B: corte de exibição (20) ou pool espacial cheio
      // (100) significam subconjunto — nunca apresentar como total.
      truncated:
        professionals.length > 20 ||
        (spatial !== undefined && professionals.length >= spatial.limit),
      items: await Promise.all(
        withDistance.slice(0, 20).map(async ({ professional, distanceMeters }) => ({
        id: professional.profile_id,
        kind: "service" as const,
        title: professional.name,
        subtitle: professional.category,
        description: professional.description,
        imageUrl: professional.logo_url,
        url: await professionalUrl(professional),
        rating: professional.rating,
        distanceMeters,
        badges: [
          professional.is_verified ? "verificado" : null,
          professional.is_accepting_clients ? "aceita clientes" : null,
          professional.price_range,
          typeof distanceMeters === "number"
            ? `${(distanceMeters / 1000).toFixed(1)} km`
            : null,
        ].filter((item): item is string => Boolean(item)),
        })),
      ),
    };
  }
}
