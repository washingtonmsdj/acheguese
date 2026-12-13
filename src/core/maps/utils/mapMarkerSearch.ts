import {
  compareNearbyRating,
  normalizeNearbyRating,
} from "@/core/nearby/utils/nearbyRating";
import { matchesNearbySearch } from "@/core/nearby/utils/nearbySearch";

/**
 * Busca/ordenação do mapa com o mesmo contrato do Perto de mim:
 * "farmacia" acha "Farmácia" (antes o mapa só baixava a caixa e o
 * acento barrava), e rating de metadata (unknown) inválido — NaN,
 * infinito, negativo, acima de 5, string — nunca é exibido nem entra
 * na ordenação "Melhor avaliados" como reputação inventada.
 */
export function matchesMapMarkerSearch(
  fields: Array<string | null | undefined>,
  query: string,
): boolean {
  return matchesNearbySearch(fields.filter(Boolean).join(" "), query);
}

/**
 * Filtro de entidade/marcador do mapa v3 (MapSearchControl e
 * MapLibreAdapterRuntime) com o mesmo contrato: os dois faziam
 * `toLowerCase().includes` próprio — sensível a acento e de termo
 * único — enquanto o restante do mapa usa o SSOT sem acento e
 * multi-termo. Categoria não-string é ignorada, nunca coagida.
 */
export function matchesMapEntitySearch(
  entity: {
    title?: string | null;
    name?: string | null;
    metadata?: Record<string, unknown>;
  },
  query: string,
): boolean {
  const category = entity.metadata?.category;
  return matchesMapMarkerSearch(
    [
      entity.title,
      entity.name,
      typeof category === "string" ? category : undefined,
    ],
    query,
  );
}

function numericMetadata(
  metadata: Record<string, unknown> | undefined,
  key: string,
): number | undefined {
  const value = metadata?.[key];
  return typeof value === "number" ? value : undefined;
}

/** Rating válido (0,5] ou null = sem avaliações. */
export function getMapMarkerRating(
  metadata: Record<string, unknown> | undefined,
): number | null {
  const rating = normalizeNearbyRating(numericMetadata(metadata, "rating"));
  return rating > 0 ? rating : null;
}

/** Contagem de avaliações só inteira positiva finita. */
export function getMapMarkerReviewCount(
  metadata: Record<string, unknown> | undefined,
): number | null {
  const count = numericMetadata(metadata, "review_count");
  return count !== undefined && Number.isInteger(count) && count > 0
    ? count
    : null;
}

/** Maior rating válido primeiro; inválido/ausente no fim. */
export function compareMapMarkerRating(
  left: { metadata?: Record<string, unknown> },
  right: { metadata?: Record<string, unknown> },
): number {
  return compareNearbyRating(
    numericMetadata(left.metadata, "rating"),
    numericMetadata(right.metadata, "rating"),
  );
}

/** Score de relevância inválido vira 0, nunca NaN no comparador. */
export function normalizeMapMarkerScore(
  score: number | null | undefined,
): number {
  return typeof score === "number" && Number.isFinite(score) ? score : 0;
}
