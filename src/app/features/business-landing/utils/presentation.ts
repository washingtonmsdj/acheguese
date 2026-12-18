import {
  getOpeningStatus,
  resolveOpenNow,
} from "@/core/business/utils/openingHoursHelpers";
import {
  compareNearbyRating,
  normalizeNearbyRating,
} from "@/core/nearby/utils/nearbyRating";
import { resolveVerifiedSeal } from "@/core/business/dataProvenance";
import type { Business as CoreBusiness } from "@/core/business/types/Business";
import type {
  Business,
  BusinessHighlight,
  BusinessSortOption,
} from "../sections/types";

type BusinessAddressLike = {
  latitude?: number;
  longitude?: number;
};

type BusinessLocationLike = {
  canonical_lat?: number;
  canonical_lng?: number;
};

function normalizeCoordinate(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function unique(values: readonly string[]): string[] {
  return [...new Set(values.filter(Boolean))];
}

function buildBusinessTags(params: {
  whatsapp?: string | null;
  serviceModes?: readonly string[] | null;
  paymentMethods?: readonly string[] | null;
  facilities?: readonly string[] | null;
}): string[] {
  const tags: string[] = [];
  const serviceModes = (params.serviceModes ?? []).map((value) => value.toLowerCase());
  const paymentMethods = (params.paymentMethods ?? []).map((value) => value.toLowerCase());
  const facilities = (params.facilities ?? []).map((value) => value.toLowerCase());

  if (params.whatsapp) {
    tags.push("WhatsApp");
  }
  if (serviceModes.some((value) => value.includes("delivery") || value.includes("domic"))) {
    tags.push("Entrega");
  }
  if (serviceModes.some((value) => value.includes("agendamento"))) {
    tags.push("Agendamento");
  }
  if (paymentMethods.some((value) => value.includes("pix"))) {
    tags.push("Pix");
  }
  if (facilities.some((value) => value.includes("estacion"))) {
    tags.push("Estacionamento");
  }

  return unique(tags).slice(0, 3);
}

export function formatDistanceLabel(business: Business): string | null {
  if (typeof business.distanceMeters === "number" && Number.isFinite(business.distanceMeters)) {
    return `${(business.distanceMeters / 1000).toFixed(1).replace(".", ",")} km`;
  }

  if (business.distance && business.distance !== "N/A") {
    return business.distance;
  }

  return null;
}

export function getBusinessTerritoryLabel(geographicPath?: string | null): string | null {
  if (!geographicPath) return null;

  const parts = geographicPath.split("/").filter(Boolean);
  const label = parts.at(-1);
  if (!label) return null;

  return label
    .split("-")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function normalizeRealBusinessEntry(business: CoreBusiness): Business {
  const address = business.address as BusinessAddressLike | undefined;
  const location = business.location as BusinessLocationLike | undefined;
  const lat =
    normalizeCoordinate(address?.latitude) ??
    normalizeCoordinate(location?.canonical_lat) ??
    0;
  const lng =
    normalizeCoordinate(address?.longitude) ??
    normalizeCoordinate(location?.canonical_lng) ??
    0;
  const openingStatus = getOpeningStatus(business.horario_funcionamento);
  const isOpen = resolveOpenNow(business.horario_funcionamento);
  const seal = resolveVerifiedSeal({
    isVerified: business.is_verified,
    metadata: business.metadata,
  });

  return {
    id: business.id,
    business_data_id: business.business_data_id,
    profile_id: business.profile_id,
    name: business.name,
    slug: business.slug,
    category: business.category || "Outros",
    subcategoria: business.subcategoria,
    rating: normalizeNearbyRating(business.rating),
    reviews: business.total_reviews || 0,
    distance: "N/A",
    walkTime: "N/A",
    description: business.description || "",
    tags: buildBusinessTags({
      whatsapp: business.whatsapp,
      serviceModes: business.modos_atendimento,
      paymentMethods: business.formas_pagamento,
      facilities: business.facilidades,
    }),
    premium: business.is_premium || false,
<<<<<<< ours
    isOpen,
    // Desconhecido nao carrega texto: superficie deriva de isOpen === null,
    // sem recuperar estado por substring de statusText.
    statusText:
      isOpen === null
=======
    isOpen: openingStatus.isOpen,
    openState: openingStatus.state,
    // Desconhecido não carrega statusText: o rótulo honesto é o próprio
    // estado, sem duplicar "Horário não informado" ao lado de "Fechado".
    statusText:
      openingStatus.state === "unknown"
>>>>>>> theirs
        ? undefined
        : (openingStatus.nextChange ?? openingStatus.message),
    neighborRecs: business.recommendations_count ?? 0,
    favoritesCount: business.favorites_count ?? 0,
    lastVisit: "",
    coords: { lat, lng },
    phone: business.phone || "",
    whatsapp: business.whatsapp || "",
    email: business.email || "",
    website: business.website || "",
    logoUrl: business.logo_url || null,
    is_premium: business.is_premium,
    is_verified: seal.showSeal,
    provenance_verdict: seal.verdict,
    geographic_path: business.geographic_path ?? business.location?.geographic_path,
    horario_funcionamento: business.horario_funcionamento,
    formas_pagamento: business.formas_pagamento,
    especialidades: business.especialidades,
    facilidades: business.facilidades,
    modos_atendimento: business.modos_atendimento,
    createdAt: business.created_at,
    isFeatured: business.is_featured,
  };
}

<<<<<<< ours

/** Texto comparável da busca da vitrine: minúsculas, sem acento, espaços únicos. */
export function normalizeShowcaseSearchText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Busca da vitrine pública (cliente): acento-insensível nos dois sentidos
 * ("acai" encontra "Açaí" e vice-versa) sobre todos os campos públicos do
 * card — nome, categoria, subcategoria, descrição, especialidades, tags e
 * território. Antes o re-filtro cliente era sensível a acento e só olhava
 * nome/categoria/descrição, descartando acertos legítimos (ex.: território).
 */
export function matchesBusinessShowcaseSearch(
  business: Business,
  query: string,
): boolean {
  const needle = normalizeShowcaseSearchText(query);
  if (!needle) return true;
  const haystacks = [
    business.name,
    business.category,
    business.subcategoria ?? "",
    business.description,
    ...(business.especialidades ?? []),
    ...business.tags,
    (business.geographic_path ?? "").replace(/[-/]/g, " "),
  ];
  return haystacks.some((value) =>
    normalizeShowcaseSearchText(value).includes(needle),
  );
=======
/**
 * O perfil ativo é o dono desta empresa? Só com os dois lados identificados:
 * anônimo nunca é dono e empresa sem profile_id não exclui ninguém.
 * Usado para o dono não contar nas métricas da própria empresa.
 */
export function isOwnedByActiveProfile(
  business: Pick<Business, "profile_id">,
  activeProfileId: string | null | undefined,
): boolean {
  return Boolean(activeProfileId) && business.profile_id === activeProfileId;
>>>>>>> theirs
}

export function buildBusinessHighlights(
  businesses: readonly Business[],
): BusinessHighlight[] {
  const used = new Set<string>();
  const pushHighlight = (
    candidates: readonly Business[],
    label: string,
    description: string,
    tone: BusinessHighlight["tone"],
    target: BusinessHighlight[],
  ) => {
    // Primeiro candidato com o sinal e ainda não usado em outro destaque.
    const source = candidates.find((business) => !used.has(business.id));
    if (!source) return;
    used.add(source.id);
    target.push({ business: source, label, description, tone });
  };

  const highlights: BusinessHighlight[] = [];
  const sortedByRecommendations = [...businesses].sort(
    (left, right) =>
      right.neighborRecs - left.neighborRecs ||
      right.favoritesCount - left.favoritesCount ||
      compareNearbyRating(left.rating, right.rating),
  );
  const sortedVerified = [...businesses].sort(
    (left, right) =>
      Number(right.is_verified) - Number(left.is_verified) ||
      compareNearbyRating(left.rating, right.rating) ||
      right.reviews - left.reviews,
  );
  const createdTime = (business: Business) => {
    const time = business.createdAt
      ? new Date(business.createdAt).getTime()
      : Number.NaN;
    return Number.isFinite(time) ? time : 0;
  };
  const sortedRecent = [...businesses].sort(
    (left, right) => createdTime(right) - createdTime(left),
  );

  // Destaque só existe com o sinal que o rótulo promete: sem recomendação,
  // sem selo de verificação ou sem data de cadastro, nenhum card é
  // rotulado como se tivesse — a seção simplesmente mostra menos (ou nada).
  const recommended = sortedByRecommendations.filter(
    (business) => business.neighborRecs > 0,
  );
  if (recommended.length > 0) {
    const top = recommended[0];
    pushHighlight(
      recommended,
      "Mais recomendada",
      top.neighborRecs === 1
        ? "1 recomendação de moradores do bairro."
        : `${top.neighborRecs} recomendações de moradores do bairro.`,
      "emerald",
      highlights,
    );
  }
  pushHighlight(
    sortedVerified.filter((business) => business.is_verified),
    "Verificada",
    "Perfil com selo de verificação pública.",
    "cyan",
    highlights,
  );
  pushHighlight(
    sortedRecent.filter((business) => createdTime(business) > 0),
    "Nova no bairro",
    "Cadastro recente na vitrine local.",
    "teal",
    highlights,
  );

  return highlights;
}

export function sortBusinesses(
  businesses: readonly Business[],
  sortBy: BusinessSortOption,
): Business[] {
  const items = [...businesses];

  switch (sortBy) {
    case "rating":
      return items.sort(
        (left, right) =>
          compareNearbyRating(left.rating, right.rating) ||
          right.reviews - left.reviews ||
          right.neighborRecs - left.neighborRecs,
      );
    case "distance":
      return items.sort((left, right) => {
        const leftDistance = left.distanceMeters ?? Number.POSITIVE_INFINITY;
        const rightDistance = right.distanceMeters ?? Number.POSITIVE_INFINITY;
        return leftDistance - rightDistance;
      });
    case "recommendations":
      return items.sort(
        (left, right) =>
          right.neighborRecs - left.neighborRecs ||
          right.favoritesCount - left.favoritesCount ||
          compareNearbyRating(left.rating, right.rating),
      );
    case "recent":
      return items.sort((left, right) => {
        const leftTime = left.createdAt ? new Date(left.createdAt).getTime() : 0;
        const rightTime = right.createdAt ? new Date(right.createdAt).getTime() : 0;
        return rightTime - leftTime;
      });
    case "relevance":
    default:
      return items.sort(
        (left, right) =>
          Number(right.is_verified) - Number(left.is_verified) ||
          right.neighborRecs - left.neighborRecs ||
          compareNearbyRating(left.rating, right.rating) ||
          right.reviews - left.reviews,
      );
  }
}
