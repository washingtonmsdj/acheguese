import {
  getOpeningStatus,
  resolveOpenNow,
} from "@/core/business/utils/openingHoursHelpers";
import {
  compareNearbyRating,
  normalizeNearbyRating,
} from "@/core/nearby/utils/nearbyRating";
import { resolveVerifiedSeal } from "@/core/business/dataProvenance";
import { isFacilitySelected } from "@/core/business/constants/facilities";
import { isPaymentMethodSelected } from "@/core/business/constants/paymentMethods";
import { isServiceModeSelected } from "@/core/business/constants/serviceModes";
import { PUBLIC_BUSINESS_STATUS } from "@/core/business/constants/businessVisibility";
import { buildWhatsAppUrl } from "@/shared/utils/contactLinks";
import { normalizeBusinessCategoryId } from "@/shared/taxonomy/businessCategories";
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

/**
 * Par de coordenadas provado de UMA fonte: os dois eixos presentes,
 * finitos, na faixa WGS84 e nunca o sentinela (0,0) de quem nunca foi
 * geocodificado. Meio-par ou eixo impossível não é localização — sem
 * mistura entre fontes e sem clamp. (Quando o SSOT de coordenadas da
 * onda 306A entrar, delegar a ele.)
 */
function provenCoordinatePair(
  lat: number | null | undefined,
  lng: number | null | undefined,
): { lat: number; lng: number } | null {
  if (
    typeof lat !== "number" ||
    typeof lng !== "number" ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    Math.abs(lat) > 90 ||
    Math.abs(lng) > 180 ||
    (lat === 0 && lng === 0)
  ) {
    return null;
  }
  return { lat, lng };
}

function unique(values: readonly string[]): string[] {
  return [...new Set(values.filter(Boolean))];
}

/** Contagem sem prova nunca é zero: é desconhecida. */
export const UNKNOWN_COUNT_LABEL = "—";

export interface LandingCountState {
  readonly isLoading: boolean;
  readonly isError: boolean;
  readonly isTerritoryLoading: boolean;
  readonly hasNextPage: boolean;
  readonly searchQuery: string;
  readonly activeCategory: string;
}

/**
 * As contagens da vitrine (categorias, hero, "Todas") derivam das linhas
 * carregadas, que são uma página (pageSize) já filtrada no servidor por
 * busca/categoria. Só são totais do território quando a leitura terminou,
 * sem erro, sem próxima página e sem filtro de servidor — fora disso,
 * exibir o número parcial afirmaria um total que os dados não provam
 * (ex.: selecionar uma categoria zerava as demais).
 */
export function isLandingCountProven(state: LandingCountState): boolean {
  return (
    !state.isLoading &&
    !state.isError &&
    !state.isTerritoryLoading &&
    !state.hasNextPage &&
    state.searchQuery.trim() === "" &&
    state.activeCategory === "all"
  );
}

export function formatLandingCount(value: number, proven: boolean): string {
  return proven ? String(value) : UNKNOWN_COUNT_LABEL;
}

/**
 * Tags são afirmações públicas: só com prova canônica. Substring crua
 * fazia "sem delivery"/"sem pix"/"sem estacionamento" ganharem o selo
 * oposto e "domicilio" (profissional vai ao cliente) virar "Entrega";
 * as flags do modelo (`tem_delivery`/`aceita_pix`) eram ignoradas.
 * Mesmos SSOTs do detalhe (309A): seletores de catálogo + flags, e
 * WhatsApp só quando o link do detalhe existiria (`buildWhatsAppUrl`).
 */
function buildBusinessTags(params: {
  whatsapp?: string | null;
  serviceModes?: readonly string[] | null;
  paymentMethods?: readonly string[] | null;
  facilities?: readonly string[] | null;
  hasDelivery?: boolean;
  acceptsPix?: boolean;
}): string[] {
  const tags: string[] = [];
  const serviceModes = params.serviceModes ?? [];

  if (buildWhatsAppUrl(params.whatsapp)) {
    tags.push("WhatsApp");
  }
  if (params.hasDelivery || isServiceModeSelected(serviceModes, "delivery")) {
    tags.push("Entrega");
  }
  // "agendamento" não é id do catálogo de modos: só a declaração exata
  // prova a tag ("sem agendamento" nunca).
  if (
    serviceModes.some((value) => value.trim().toLowerCase() === "agendamento")
  ) {
    tags.push("Agendamento");
  }
  if (
    params.acceptsPix ||
    isPaymentMethodSelected(params.paymentMethods ?? [], "pix")
  ) {
    tags.push("Pix");
  }
  if (isFacilitySelected(params.facilities ?? [], "estacionamento")) {
    tags.push("Estacionamento");
  }

  return unique(tags).slice(0, 3);
}

/**
 * SSOT da distância provada da listagem pública (card, hasNearbyData e
 * ordenação "Mais próximas"): número só prova se finito e ≥ 0; a string
 * legada só prova no formato canônico "N m"/"N km". Negativo/NaN/infinito/
 * texto arbitrário/tipo errado ⇒ `null` (sem prova, fail-closed).
 */
export function provenDistanceMeters(business: Business): number | null {
  if (
    typeof business.distanceMeters === "number" &&
    Number.isFinite(business.distanceMeters) &&
    business.distanceMeters >= 0
  ) {
    return business.distanceMeters;
  }

  // A string legada só prova distância no formato canônico "N m"/"N km";
  // texto arbitrário ("perto", "-5 km", "N/A") nunca é ecoado ao público.
  const raw = business.distance?.trim().toLowerCase();
  if (!raw) return null;
  const unit = raw.endsWith("km") ? "km" : raw.endsWith("m") ? "m" : null;
  if (!unit) return null;
  const numeric = raw.slice(0, -unit.length).trim();
  // Formato canônico estrito: dígitos com um separador decimal opcional.
  if (!numeric || [...numeric].some((ch) => !(ch >= "0" && ch <= "9") && ch !== "." && ch !== ",")) return null;
  const parts = numeric.split(/[.,]/);
  if (parts.length > 2 || parts.some((part) => part.length === 0)) return null;
  const value = Number(parts.join("."));
  if (!Number.isFinite(value) || value < 0) return null;
  return unit === "km" ? value * 1000 : value;
}

export function hasProvenDistance(businesses: readonly Business[]): boolean {
  return businesses.some((business) => provenDistanceMeters(business) !== null);
}

/**
 * Rótulo de distância dos cards públicos: só distância provada
 * (finita, não-negativa). Sem prova ⇒ `null` e o card omite o chip —
 * ausência declarada, nunca "-1,5 km" nem texto cru do produtor.
 */
export function formatDistanceLabel(business: Business): string | null {
  const meters = provenDistanceMeters(business);
  if (meters === null) return null;
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(1).replace(".", ",")} km`;
}

/**
 * Nota do card da landing/diretório só com par provado (onda 342A):
 * média em (0,5] E contagem inteira > 0. Nota stale com 0 avaliações
 * não vira reputação; contagem provada sem média não é negada como
 * "sem avaliações"; contagem inválida (negativa/fracionária/NaN/∞,
 * que o mapper deixava passar com `total_reviews || 0`) é
 * desconhecida — erro ≠ vazio, nunca exibida crua como "(-3)".
 */
export type LandingCardRating =
  | { kind: "rated"; rating: number; reviews: number }
  | { kind: "count-only"; reviews: number }
  | { kind: "none" }
  | { kind: "unknown" };

export function resolveLandingCardRating(business: {
  rating: number;
  reviews: number;
}): LandingCardRating {
  const { reviews } = business;
  if (
    typeof reviews !== "number" ||
    !Number.isFinite(reviews) ||
    !Number.isInteger(reviews) ||
    reviews < 0
  ) {
    return { kind: "unknown" };
  }
  if (reviews === 0) return { kind: "none" };
  const rating = normalizeNearbyRating(business.rating);
  return rating > 0
    ? { kind: "rated", rating, reviews }
    : { kind: "count-only", reviews };
}

/**
 * Marcador do mapa do hero da landing (onda 344A, residual da 301A):
 * o pin só afirma fato provado. A nota só entra com o par
 * média+contagem do SSOT acima (stale com 0 avaliações não vira
 * reputação no popup do mapa); e `status` é o status da entidade
 * publicada que a listagem pública já filtrou (`active`), não o
 * horário — empresa fechada agora ou sem horário conhecido não é
 * entidade `inactive`.
 */
export function buildHeroBusinessMarker(business: Business) {
  const cardRating = resolveLandingCardRating(business);
  return {
    id: business.id,
    type: "business" as const,
    coordinates: {
      latitude: business.coords.lat,
      longitude: business.coords.lng,
    },
    title: business.name,
    status: PUBLIC_BUSINESS_STATUS,
    metadata: {
      ...(resolveHeroMarkerCategory(business.category)
        ? { category: resolveHeroMarkerCategory(business.category) }
        : {}),
      ...(cardRating.kind === "rated"
        ? { rating: cardRating.rating }
        : {}),
    },
  };
}

/**
 * Categoria do marcador do hero da landing (onda 345A, residual da
 * 344A): `metadata.category` é slug de máquina — o ícone do pin casa
 * `config.slug === metadata.category` e o popup deriva o rótulo
 * público dele. Id cru/variante ("Saúde", "clinica", o fallback
 * "Outros" do mapper) não casava slug nenhum: pin sem ícone de
 * categoria e popup exibindo o id interno sem acento. Só slug
 * canônico da taxonomia entra; ausência é omitida (nunca afirma
 * categoria não declarada) e categoria declarada desconhecida cai
 * fail-closed em "outros", nunca crua.
 */
export function resolveHeroMarkerCategory(
  category: string | null | undefined,
): string | undefined {
  if (typeof category !== "string" || !category.trim()) return undefined;
  return normalizeBusinessCategoryId(category);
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
  // Endereço provado tem prioridade; senão o par canônico do território;
  // senão o sentinela (0,0), que o mapa da landing filtra (sem pino).
  const coords =
    provenCoordinatePair(address?.latitude, address?.longitude) ??
    provenCoordinatePair(location?.canonical_lat, location?.canonical_lng) ?? {
      lat: 0,
      lng: 0,
    };
  const openingStatus = getOpeningStatus(business.horario_funcionamento);
  const isOpen = resolveOpenNow(business.horario_funcionamento);
  const seal = resolveVerifiedSeal({
    isVerified: business.is_verified,
    metadata: business.metadata,
  });

  return {
    id: business.id,
    business_data_id: business.business_data_id,
    name: business.name,
    slug: business.slug,
    // Ausência é ausência: inventar "Outros" afirmava categoria não
    // declarada (e nem casava o slug "outros" do pin do hero).
    category:
      typeof business.category === "string" ? business.category.trim() : "",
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
      hasDelivery: business.tem_delivery,
      acceptsPix: business.aceita_pix,
    }),
    hasDelivery: business.tem_delivery,
    acceptsPix: business.aceita_pix,
    premium: business.is_premium || false,
    isOpen,
    // Desconhecido nao carrega texto: superficie deriva de isOpen === null,
    // sem recuperar estado por substring de statusText.
    statusText:
      isOpen === null
        ? undefined
        : (openingStatus.nextChange ?? openingStatus.message),
    neighborRecs: business.recommendations_count ?? 0,
    favoritesCount: business.favorites_count ?? 0,
    lastVisit: "",
    coords,
    phone: business.phone || "",
    // Sem número discável não há WhatsApp público: texto como "não tem"
    // não pode acender tag/indicador/filtro (mesmo gate do detalhe).
    whatsapp: buildWhatsAppUrl(business.whatsapp) ? (business.whatsapp ?? "") : "",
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

/**
 * Janela em que um perfil pode ser anunciado como "Nova no bairro".
 * SSOT local do rótulo: fora dela (ou sem data válida) o destaque não existe.
 */
const NEW_BUSINESS_WINDOW_MS = 90 * 24 * 60 * 60 * 1000;

function provenCount(value: number): number {
  return Number.isFinite(value) && value > 0 ? value : 0;
}

function createdAtTime(business: Business): number | null {
  if (!business.createdAt) return null;
  const time = new Date(business.createdAt).getTime();
  return Number.isFinite(time) ? time : null;
}

export function buildBusinessHighlights(
  businesses: readonly Business[],
): BusinessHighlight[] {
  const used = new Set<string>();
  const highlights: BusinessHighlight[] = [];
  const pushHighlight = (
    source: Business | undefined,
    label: string,
    description: string,
    tone: BusinessHighlight["tone"],
  ) => {
    if (!source || used.has(source.id)) return;
    used.add(source.id);
    highlights.push({ business: source, label, description, tone });
  };
  // Candidato já usado em outro destaque não bloqueia o próximo provado.
  const firstUnused = (
    sorted: readonly Business[],
    proven: (business: Business) => boolean,
  ) => sorted.find((business) => !used.has(business.id) && proven(business));

  const sortedByRecommendations = [...businesses].sort(
    (left, right) =>
      provenCount(right.neighborRecs) - provenCount(left.neighborRecs) ||
      provenCount(right.favoritesCount) - provenCount(left.favoritesCount) ||
      compareNearbyRating(left.rating, right.rating),
  );
  const sortedVerified = [...businesses].sort(
    (left, right) =>
      Number(right.is_verified === true) - Number(left.is_verified === true) ||
      compareNearbyRating(left.rating, right.rating) ||
      provenCount(right.reviews) - provenCount(left.reviews),
  );
  const sortedRecent = [...businesses].sort(
    (left, right) => (createdAtTime(right) ?? 0) - (createdAtTime(left) ?? 0),
  );

  // Sem prova não há destaque: nunca rotular empresa qualquer de
  // "Mais recomendada"/"Verificada"/"Nova no bairro" por fallback.
  pushHighlight(
    firstUnused(sortedByRecommendations, (b) => provenCount(b.neighborRecs) > 0),
    "Mais recomendada",
    "Negocio com mais sinais de confianca da comunidade.",
    "emerald",
  );
  pushHighlight(
    firstUnused(sortedVerified, (b) => b.is_verified === true),
    "Verificada",
    "Perfil com validacao publica e operacao mais confiavel.",
    "cyan",
  );
  const now = Date.now();
  pushHighlight(
    firstUnused(sortedRecent, (b) => {
      const time = createdAtTime(b);
      return time !== null && time <= now && now - time <= NEW_BUSINESS_WINDOW_MS;
    }),
    "Nova no bairro",
    "Novo perfil em ascensao na vitrine local.",
    "teal",
  );

  return highlights;
}

/**
 * Contagem só ordena quando provada: finita e positiva. NaN/Infinity/
 * negativa é ausência de prova (0) — nunca lidera a listagem nem deixa o
 * comparador instável (subtração com NaN).
 */

/**
 * Data de criação só ordena quando provada: parseável, finita e não-futura.
 * Futura/inválida/ausente é ausência de prova (0, fim da fila) — nunca a
 * empresa "mais recente".
 */
function provenCreatedTime(value: string | undefined, now: number): number {
  if (!value) return 0;
  const time = new Date(value).getTime();
  return Number.isFinite(time) && time > 0 && time <= now ? time : 0;
}

export function sortBusinesses(
  businesses: readonly Business[],
  // "distance" não é oferecido na UI (sem produtor provado — onda 325A),
  // mas a ordenação interna segue fail-closed só com distância provada.
  sortBy: BusinessSortOption | "distance",
): Business[] {
  const items = [...businesses];

  switch (sortBy) {
    case "rating":
      return items.sort(
        (left, right) =>
          compareNearbyRating(left.rating, right.rating) ||
          provenCount(right.reviews) - provenCount(left.reviews) ||
          provenCount(right.neighborRecs) - provenCount(left.neighborRecs),
      );
    case "distance":
      // Só distância provada ordena: sem prova vai depois das provadas,
      // estável na ordem original — nunca lidera nem finge proximidade.
      return items.sort((left, right) => {
        const leftDistance = provenDistanceMeters(left);
        const rightDistance = provenDistanceMeters(right);
        if (leftDistance === null && rightDistance === null) return 0;
        if (leftDistance === null) return 1;
        if (rightDistance === null) return -1;
        return leftDistance - rightDistance;
      });
    case "recommendations":
      return items.sort(
        (left, right) =>
          provenCount(right.neighborRecs) - provenCount(left.neighborRecs) ||
          provenCount(right.favoritesCount) -
            provenCount(left.favoritesCount) ||
          compareNearbyRating(left.rating, right.rating),
      );
    case "recent": {
      const now = Date.now();
      return items.sort(
        (left, right) =>
          provenCreatedTime(right.createdAt, now) -
          provenCreatedTime(left.createdAt, now),
      );
    }
    case "relevance":
    default:
      return items.sort(
        (left, right) =>
          Number(right.is_verified) - Number(left.is_verified) ||
          provenCount(right.neighborRecs) - provenCount(left.neighborRecs) ||
          compareNearbyRating(left.rating, right.rating) ||
          provenCount(right.reviews) - provenCount(left.reviews),
      );
  }
}

// Contagem de resultados da listagem pública (onda327a): o número exibido é
// o tamanho da página carregada (filtrada no cliente), não o total do
// servidor. Só é total com leitura completa provada (sem loading/erro e
// hasNextPage === false); página parcial vira "N+", loading/erro nunca
// viram "0 empresas encontradas".
export interface BusinessResultCountState {
  readonly count: number;
  readonly isLoading?: boolean;
  readonly isError?: boolean;
  readonly hasNextPage?: boolean;
}

function provenResultCount(count: number): number | null {
  return typeof count === "number" && Number.isFinite(count) && count >= 0
    ? Math.floor(count)
    : null;
}

export function isBusinessResultCountComplete(
  state: BusinessResultCountState,
): boolean {
  return (
    !state.isLoading &&
    !state.isError &&
    state.hasNextPage === false &&
    provenResultCount(state.count) !== null
  );
}

export function formatBusinessResultCountShort(
  state: BusinessResultCountState,
): string | null {
  if (state.isLoading || state.isError) return null;
  const count = provenResultCount(state.count);
  if (count === null) return null;
  return isBusinessResultCountComplete(state) ? String(count) : `${count}+`;
}

export function formatBusinessResultCountLabel(
  state: BusinessResultCountState,
): string {
  if (state.isLoading) return "Carregando empresas…";
  if (state.isError) return "Não foi possível carregar as empresas";
  const count = provenResultCount(state.count) ?? 0;
  if (isBusinessResultCountComplete(state)) {
    return `${count} ${count === 1 ? "empresa encontrada" : "empresas encontradas"}`;
  }
  return count > 0
    ? `${count}+ empresas encontradas`
    : "Nenhuma empresa encontrada até aqui";
}
