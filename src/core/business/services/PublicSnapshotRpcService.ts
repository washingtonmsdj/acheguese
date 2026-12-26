import { callRPC } from "@/integrations/supabase";
import { SERVICE_MODES } from "@/core/business/constants";
import { EntityContactService, type EntityContact } from "@/core/contact";
import { resolveMediaAssetSource } from "@/shared/media/mediaAssetReference";
import { logger } from "@/shared/utils/logger";
import {
  brlAmountToCents,
  centsToBrlAmount,
} from "@/shared/utils/currency";
import { BUSINESS_CATEGORIES } from "@/shared/taxonomy/businessCategories";
import type { Business, BusinessHours } from "@/core/business/types/Business";
import type {
  GastronomyBusiness,
  GastronomyProfile,
  PriceRange,
} from "@/core/business/types/gastronomy";
import type {
  DiscountType,
  MenuCategory,
  MenuItemAddon,
  MenuItemAvailability,
  MenuItemVariant,
  MenuItemWithRelations,
  MenuPromotion,
  MenuWithCategories,
} from "@/core/business/types/gastronomyMenu";
import type {
  PublicBusinessSnapshot,
  PublicGastronomyPreviewItem,
  PublicGastronomySnapshot,
  PublicSlugRouteParams,
  PublicSnapshotIdentity,
  PublicSnapshotInstitutional,
  PublicSnapshotSeo,
  PublicSnapshotVerticals,
} from "@/core/business/types/publicSnapshots";
import type { VerticalKey } from "@/core/verticals";
import { normalizeBusinessHours } from "@/core/business/utils/openingHoursHelpers";

/**
 * Parser profundo do snapshot publico (RPC JSONB).
 *
 * O guard antigo era raso: conferia meia duzia de campos e o resto
 * atravessava por cast. rating texto quebrava `.toFixed` na tela,
 * is_premium/is_verified "true" (string) concediam selo, preco de item
 * corrompido ia para a vitrine e chave desconhecida (inclusive contato
 * cru da RPC) vazava para o cliente.
 *
 * Regras: construcao explicita campo a campo, chave desconhecida nao
 * atravessa; essencial corrompido (identidade, nome, business id,
 * canonical) derruba o snapshot inteiro (null); campo profundo
 * corrompido vira ausencia declarada ou item descartado, nunca valor
 * fingido. Contato (phone/whatsapp/email) da RPC e sempre descartado:
 * quem decide visibilidade e o broker de contato autenticado.
 */

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function toNonEmptyString(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function toStringOrEmpty(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/** Imagem pronta para a tela: a referência guardada vira endereço público. */
function toImageSource(value: unknown): string | undefined {
  return resolveMediaAssetSource(toNonEmptyString(value)) ?? undefined;
}

function toImageSources(value: unknown): string[] {
  return toStringArray(value).flatMap((item) => toImageSource(item) ?? []);
}

function toStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => (typeof item === "string" ? item.trim() : ""))
    .filter((item) => item.length > 0);
}

function toBoolean(value: unknown): boolean | undefined {
  if (typeof value === "boolean") return value;
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    if (["true", "1", "sim", "yes"].includes(normalized)) return true;
    if (["false", "0", "nao", "no"].includes(normalized)) return false;
  }
  return undefined;
}

/** Selo/privilegio so com boolean provado; "true" texto nunca concede. */
function toStrictBoolean(value: unknown): boolean {
  return value === true;
}

function toFiniteNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function toCount(value: unknown): number {
  const parsed = toFiniteNumber(value);
  return parsed !== undefined && Number.isSafeInteger(parsed) && parsed >= 0
    ? parsed
    : 0;
}

function toRating(value: unknown): number {
  const parsed = toFiniteNumber(value);
  return parsed !== undefined && parsed >= 0 && parsed <= 5 ? parsed : 0;
}

/**
 * Valor exato em centavos via SSOT de dinheiro: ida e volta
 * reais→centavos→reais idêntica prova no máximo 2 casas, sem
 * arredondamento local. Fora do inteiro seguro também reprova.
 */
function isExactBrlAmount(value: number): boolean {
  try {
    return centsToBrlAmount(brlAmountToCents(value)) === value;
  } catch {
    return false;
  }
}

/** Dinheiro provado: finito, >= 0 e no maximo 2 casas. */
function toMoney(value: unknown): number | undefined {
  const parsed = toFiniteNumber(value);
  if (parsed === undefined || parsed < 0) return undefined;
  return isExactBrlAmount(parsed) ? parsed : undefined;
}

function toPath(value: unknown): string | undefined {
  const parsed = toNonEmptyString(value);
  return parsed && parsed.startsWith("/") && !parsed.startsWith("//")
    ? parsed
    : undefined;
}

// Shape de horario e SSOT de openingHoursHelpers (onda 18): o parser
// anterior aceitava qualquer dia/string e descartava `closed`
// nao-booleano, o que transformava entrada malformada em aberta.
function parseOpeningHours(value: unknown): BusinessHours | undefined {
  return normalizeBusinessHours(value);
}

const VALID_SERVICE_MODES = new Set(SERVICE_MODES.map((mode) => mode.id));

/**
 * Modos provados, nunca inventados: lista valida da empresa (ou do
 * metadata legado) atravessa filtrada; sem lista provada, so o
 * tem_delivery afirmativo prova o modo "delivery". Ausencia/corrupcao
 * vira lista vazia declarada — a pagina publica nao afirma atendimento
 * presencial (nem qualquer modo) sem prova.
 */
function resolveServiceModes(business: Record<string, unknown>): string[] {
  const metadata = isRecord(business.metadata) ? business.metadata : null;
  const fromBusiness = toStringArray(business.modos_atendimento)
    .filter((mode) => VALID_SERVICE_MODES.has(mode));
  if (fromBusiness.length > 0) return [...new Set(fromBusiness)];

  const fromMetadata = metadata
    ? toStringArray(metadata.modos_atendimento).filter((mode) => VALID_SERVICE_MODES.has(mode))
    : [];
  if (fromMetadata.length > 0) return [...new Set(fromMetadata)];

  const temDelivery =
    toBoolean(business.tem_delivery) ??
    (metadata ? toBoolean(metadata.tem_delivery) : undefined);

  return temDelivery === true ? ["delivery"] : [];
}

function parseAddress(value: unknown): Business["address"] {
  if (!isRecord(value)) return undefined;
  const latitude = toFiniteNumber(value.latitude);
  const longitude = toFiniteNumber(value.longitude);
  return {
    street: toNonEmptyString(value.street) ?? null,
    number: toNonEmptyString(value.number) ?? null,
    complement: toNonEmptyString(value.complement) ?? null,
    postal_code: toNonEmptyString(value.postal_code) ?? null,
    latitude:
      latitude !== undefined && latitude >= -90 && latitude <= 90
        ? latitude
        : null,
    longitude:
      longitude !== undefined && longitude >= -180 && longitude <= 180
        ? longitude
        : null,
  };
}

function parseLocation(value: unknown): Business["location"] {
  if (!isRecord(value)) return undefined;
  const name = toNonEmptyString(value.name);
  const fullName = toNonEmptyString(value.full_name);
  if (!name && !fullName) return undefined;
  const canonicalLat = toFiniteNumber(value.canonical_lat);
  const canonicalLng = toFiniteNumber(value.canonical_lng);
  return {
    name: name ?? fullName ?? "",
    full_name: fullName ?? name ?? "",
    geographic_path: toNonEmptyString(value.geographic_path) ?? null,
    canonical_lat:
      canonicalLat !== undefined && canonicalLat >= -90 && canonicalLat <= 90
        ? canonicalLat
        : null,
    canonical_lng:
      canonicalLng !== undefined && canonicalLng >= -180 && canonicalLng <= 180
        ? canonicalLng
        : null,
  };
}

const BUSINESS_STATUSES = new Set(["active", "inactive", "pending", "suspended"]);

function parseBusiness(
  value: unknown,
  fallbackName: string,
): Business | null {
  if (!isRecord(value)) return null;
  const id = toNonEmptyString(value.id);
  const profileId = toNonEmptyString(value.profile_id);
  if (!id || !profileId) return null;

  const modes = resolveServiceModes(value);
  const category = BUSINESS_CATEGORIES.includes(
    value.category as (typeof BUSINESS_CATEGORIES)[number],
  )
    ? (value.category as Business["category"])
    : "outros";
  // Fail-closed: so status conhecido da RPC passa. Ausente ou desconhecido
  // vira "unknown" declarado — nunca "active" inventado, que afirmaria
  // empresa ativa (e liberaria gates de status === "active") sem prova.
  const status: Business["status"] =
    typeof value.status === "string" && BUSINESS_STATUSES.has(value.status)
      ? (value.status as Business["status"])
      : "unknown";

  return {
    id,
    business_data_id: toNonEmptyString(value.business_data_id),
    profile_id: profileId,
    name: toNonEmptyString(value.name) ?? fallbackName,
    description: toStringOrEmpty(value.description),
    category,
    subcategoria: toNonEmptyString(value.subcategoria),
    // Contato nunca vem da RPC publica; broker autenticado anexa depois.
    website: toNonEmptyString(value.website),
    location_id: toNonEmptyString(value.location_id) ?? null,
    address_id: toNonEmptyString(value.address_id) ?? null,
    business_address: toNonEmptyString(value.business_address),
    business_city: toNonEmptyString(value.business_city),
    business_state: toNonEmptyString(value.business_state),
    business_zip: toNonEmptyString(value.business_zip),
    address: parseAddress(value.address),
    location: parseLocation(value.location),
    geographic_path: toNonEmptyString(value.geographic_path) ?? null,
    horario_funcionamento: parseOpeningHours(value.horario_funcionamento),
    // SSOT: tem_delivery deriva dos modos provados, nunca o contrario
    // solto — flag legado conflitante nao promete delivery sem modo.
    tem_delivery: modes.includes("delivery"),
    aceita_cartao: toBoolean(value.aceita_cartao) ?? false,
    aceita_pix: toBoolean(value.aceita_pix) ?? false,
    logo_url: toImageSource(value.logo_url),
    banner_url: toImageSource(value.banner_url),
    fotos: toImageSources(value.fotos),
    status,
    rating: toRating(value.rating),
    total_reviews: toCount(value.total_reviews),
    favorites_count: toCount(value.favorites_count),
    recommendations_count: toCount(value.recommendations_count),
    total_products: toCount(value.total_products),
    is_premium: toStrictBoolean(value.is_premium),
    is_verified: toStrictBoolean(value.is_verified),
    can_post_vagas: toStrictBoolean(value.can_post_vagas),
    is_featured: toStrictBoolean(value.is_featured),
    slug: toNonEmptyString(value.slug),
    formas_pagamento: toStringArray(value.formas_pagamento),
    especialidades: toStringArray(value.especialidades),
    facilidades: toStringArray(value.facilidades),
    modos_atendimento: modes,
    instagram: toNonEmptyString(value.instagram),
    facebook: toNonEmptyString(value.facebook),
    created_at: toStringOrEmpty(value.created_at),
    updated_at: toStringOrEmpty(value.updated_at),
  };
}

function resolveAddressText(business: Business): string | null {
  if (business.business_address) return business.business_address;
  const address = business.address;
  if (!address) return null;
  const composed = [address.street, address.number, address.complement]
    .filter(Boolean)
    .join(", ");
  return composed || null;
}

function resolveLocationText(business: Business): string | null {
  if (business.location?.full_name) return business.location.full_name;
  const cityState = [business.business_city, business.business_state]
    .filter(Boolean)
    .join(" - ");
  return business.location?.name ?? (cityState || null);
}

function parseIdentity(value: unknown): PublicSnapshotIdentity | null {
  if (!isRecord(value)) return null;
  const profileId = toNonEmptyString(value.profileId);
  const slug = toNonEmptyString(value.slug);
  const canonicalBusinessUrl = toPath(value.canonicalBusinessUrl);
  if (!profileId || !slug || !canonicalBusinessUrl) return null;
  return {
    profileId,
    businessId: toNonEmptyString(value.businessId) ?? null,
    slug,
    displayName: toNonEmptyString(value.displayName) ?? slug,
    canonicalBusinessUrl,
  };
}

function parseInstitutional(
  value: unknown,
): PublicSnapshotInstitutional | null {
  if (!isRecord(value)) return null;
  const name = toNonEmptyString(value.name);
  if (!name) return null;
  const business = parseBusiness(value.business, name);
  if (!business) return null;
  const openStatus = isRecord(value.openStatus) ? value.openStatus : null;
  return {
    name,
    description: toStringOrEmpty(value.description),
    category: toStringOrEmpty(value.category),
    subcategory: toNonEmptyString(value.subcategory),
    logoUrl: toImageSource(value.logoUrl),
    bannerUrl: toImageSource(value.bannerUrl),
    photos: toImageSources(value.photos),
    addressText:
      toNonEmptyString(value.addressText) ?? resolveAddressText(business),
    locationText:
      toNonEmptyString(value.locationText) ?? resolveLocationText(business),
    website: toNonEmptyString(value.website),
    openStatus: {
      open:
        openStatus && typeof openStatus.open === "boolean"
          ? openStatus.open
          : null,
      todayHours: openStatus
        ? (toNonEmptyString(openStatus.todayHours) ?? null)
        : null,
    },
    openingHours: parseOpeningHours(value.openingHours),
    rating: toRating(value.rating),
    reviewCount: toCount(value.reviewCount),
    business,
  };
}

const VERTICAL_KEYS: readonly VerticalKey[] = ["gastronomy", "education"];

function parseVerticals(value: unknown): PublicSnapshotVerticals {
  const record = isRecord(value) ? value : {};
  const activeVerticals = toStringArray(record.activeVerticals).filter(
    (key): key is VerticalKey =>
      VERTICAL_KEYS.includes(key as VerticalKey),
  );
  const primary = toNonEmptyString(record.primaryVertical);
  const urlsRecord = isRecord(record.verticalPublicUrls)
    ? record.verticalPublicUrls
    : {};
  const verticalPublicUrls: Partial<Record<VerticalKey, string>> = {};
  for (const key of VERTICAL_KEYS) {
    const url = toPath(urlsRecord[key]);
    if (url) verticalPublicUrls[key] = url;
  }
  return {
    activeVerticals: [...new Set(activeVerticals)],
    primaryVertical:
      primary && activeVerticals.includes(primary as VerticalKey)
        ? (primary as VerticalKey)
        : null,
    canonicalVerticalUrl: toPath(record.canonicalVerticalUrl) ?? null,
    verticalPublicUrls,
  };
}

function parseSeo(value: unknown): PublicSnapshotSeo | null {
  if (!isRecord(value)) return null;
  const canonical = toPath(value.canonical);
  if (!canonical) return null;
  const robots = toNonEmptyString(value.robots);
  return {
    title: toStringOrEmpty(value.title),
    description: toStringOrEmpty(value.description),
    canonical,
    // Robots corrompido fecha para noindex, nunca abre indexacao.
    robots:
      robots && /^(index|noindex), (follow|nofollow)$/.test(robots)
        ? robots
        : "noindex, follow",
    schemaType: value.schemaType === "Restaurant" ? "Restaurant" : "LocalBusiness",
    hasLocalBusinessSchema: toStrictBoolean(value.hasLocalBusinessSchema),
    hasRestaurantSchema: toStrictBoolean(value.hasRestaurantSchema),
  };
}

function parsePreview(value: unknown): PublicGastronomyPreviewItem[] {
  if (!Array.isArray(value)) return [];
  const items: PublicGastronomyPreviewItem[] = [];
  for (const entry of value) {
    if (!isRecord(entry)) continue;
    const id = toNonEmptyString(entry.id);
    const name = toNonEmptyString(entry.name);
    const priceLabel = toNonEmptyString(entry.priceLabel);
    const menuUrl = toPath(entry.menuUrl);
    if (!id || !name || !priceLabel || !menuUrl) continue;
    items.push({
      id,
      name,
      imageUrl: toImageSource(entry.imageUrl),
      priceFrom: toMoney(entry.priceFrom),
      priceLabel,
      menuUrl,
    });
  }
  return items;
}

function parseBusinessSnapshot(value: unknown): PublicBusinessSnapshot | null {
  if (!isRecord(value)) return null;
  const identity = parseIdentity(value.identity);
  const institutional = parseInstitutional(value.institutional);
  const seo = parseSeo(value.seo);
  if (!identity || !institutional || !seo) return null;
  return {
    identity,
    institutional,
    verticals: parseVerticals(value.verticals),
    gastronomyPreview: parsePreview(value.gastronomyPreview),
    seo,
  };
}

const PRICE_RANGES: readonly PriceRange[] = ["$", "$$", "$$$", "$$$$"];
const PROFILE_STATUSES = new Set(["active", "inactive", "temporarily_closed"]);

function parseGastronomyProfile(
  value: unknown,
  businessDataId: string,
): GastronomyProfile | null {
  if (!isRecord(value)) return null;
  const id = toNonEmptyString(value.id);
  if (!id) return null;
  return {
    id,
    business_id: toNonEmptyString(value.business_id) ?? businessDataId,
    niche_key: toNonEmptyString(value.niche_key),
    cuisine_type: toStringOrEmpty(value.cuisine_type),
    cuisine_subtypes: toStringArray(value.cuisine_subtypes),
    price_range: PRICE_RANGES.includes(value.price_range as PriceRange)
      ? (value.price_range as PriceRange)
      : "$$",
    delivery_enabled: toStrictBoolean(value.delivery_enabled),
    takeout_enabled: toStrictBoolean(value.takeout_enabled),
    dine_in_enabled: toStrictBoolean(value.dine_in_enabled),
    delivery_fee: toMoney(value.delivery_fee),
    delivery_time_min: toFiniteNumber(value.delivery_time_min),
    delivery_time_max: toFiniteNumber(value.delivery_time_max),
    minimum_order: toMoney(value.minimum_order),
    accepts_reservations: toStrictBoolean(value.accepts_reservations),
    has_parking: toStrictBoolean(value.has_parking),
    has_wifi: toStrictBoolean(value.has_wifi),
    has_accessibility: toStrictBoolean(value.has_accessibility),
    has_kids_area: toStrictBoolean(value.has_kids_area),
    has_live_music: toStrictBoolean(value.has_live_music),
    seating_capacity: toFiniteNumber(value.seating_capacity),
    status:
      typeof value.status === "string" && PROFILE_STATUSES.has(value.status)
        ? (value.status as GastronomyProfile["status"])
        : "inactive",
    // Metadata crua do perfil nao atravessa: sem consumidor publico.
    metadata: {},
    created_at: toStringOrEmpty(value.created_at),
    updated_at: toStringOrEmpty(value.updated_at),
  };
}

function parseVariant(value: unknown, itemId: string): MenuItemVariant | null {
  if (!isRecord(value)) return null;
  const id = toNonEmptyString(value.id);
  const name = toNonEmptyString(value.name);
  const priceAdjustment = toFiniteNumber(value.price_adjustment);
  if (!id || !name || priceAdjustment === undefined) return null;
  if (!isExactBrlAmount(priceAdjustment)) {
    return null;
  }
  return {
    id,
    item_id: toNonEmptyString(value.item_id) ?? itemId,
    name,
    description: toNonEmptyString(value.description),
    price_adjustment: priceAdjustment,
    is_default: toStrictBoolean(value.is_default),
    is_available: toStrictBoolean(value.is_available),
    display_order: toCount(value.display_order),
    created_at: toStringOrEmpty(value.created_at),
    updated_at: toStringOrEmpty(value.updated_at),
  };
}

function parseAddon(value: unknown, itemId: string): MenuItemAddon | null {
  if (!isRecord(value)) return null;
  const id = toNonEmptyString(value.id);
  const name = toNonEmptyString(value.name);
  const price = toMoney(value.price);
  if (!id || !name || price === undefined) return null;
  const maxQuantity = toFiniteNumber(value.max_quantity);
  return {
    id,
    item_id: toNonEmptyString(value.item_id) ?? itemId,
    name,
    description: toNonEmptyString(value.description),
    price,
    max_quantity:
      maxQuantity !== undefined &&
      Number.isSafeInteger(maxQuantity) &&
      maxQuantity >= 1
        ? maxQuantity
        : 1,
    is_available: toStrictBoolean(value.is_available),
    display_order: toCount(value.display_order),
    created_at: toStringOrEmpty(value.created_at),
    updated_at: toStringOrEmpty(value.updated_at),
  };
}

function parseAvailability(
  value: unknown,
  itemId: string,
): MenuItemAvailability | null {
  if (!isRecord(value)) return null;
  const id = toNonEmptyString(value.id);
  const dayOfWeek = toFiniteNumber(value.day_of_week);
  const startTime = toNonEmptyString(value.start_time);
  const endTime = toNonEmptyString(value.end_time);
  if (
    !id ||
    dayOfWeek === undefined ||
    !Number.isSafeInteger(dayOfWeek) ||
    dayOfWeek < 0 ||
    dayOfWeek > 6 ||
    !startTime ||
    !endTime
  ) {
    return null;
  }
  return {
    id,
    item_id: toNonEmptyString(value.item_id) ?? itemId,
    day_of_week: dayOfWeek,
    start_time: startTime,
    end_time: endTime,
    is_available: toStrictBoolean(value.is_available),
    created_at: toStringOrEmpty(value.created_at),
    updated_at: toStringOrEmpty(value.updated_at),
  };
}

function parseMenuItem(
  value: unknown,
  categoryId: string,
): MenuItemWithRelations | null {
  if (!isRecord(value)) return null;
  const id = toNonEmptyString(value.id);
  const name = toNonEmptyString(value.name);
  const basePrice = toMoney(value.base_price);
  // Item sem preco provado nao entra na vitrine: preco fingido e pior
  // que item ausente.
  if (!id || !name || basePrice === undefined) return null;
  const metadata = isRecord(value.metadata) ? value.metadata : null;
  const ordersCount = metadata ? toFiniteNumber(metadata.orders_count) : undefined;
  return {
    id,
    category_id: toNonEmptyString(value.category_id) ?? categoryId,
    name,
    description: toNonEmptyString(value.description),
    base_price: basePrice,
    image_url: toImageSource(value.image_url),
    preparation_time: toFiniteNumber(value.preparation_time),
    calories: toFiniteNumber(value.calories),
    is_vegetarian: toStrictBoolean(value.is_vegetarian),
    is_vegan: toStrictBoolean(value.is_vegan),
    is_gluten_free: toStrictBoolean(value.is_gluten_free),
    is_lactose_free: toStrictBoolean(value.is_lactose_free),
    is_spicy: toStrictBoolean(value.is_spicy),
    spicy_level: toFiniteNumber(value.spicy_level),
    ingredients: toStringArray(value.ingredients),
    allergens: toStringArray(value.allergens),
    is_available: toStrictBoolean(value.is_available),
    is_featured: toStrictBoolean(value.is_featured),
    display_order: toCount(value.display_order),
    // So orders_count atravessa (ordenacao por popularidade); resto da
    // metadata crua fica fora do snapshot publico.
    metadata:
      ordersCount !== undefined && ordersCount >= 0
        ? { orders_count: ordersCount }
        : {},
    created_at: toStringOrEmpty(value.created_at),
    updated_at: toStringOrEmpty(value.updated_at),
    variants: Array.isArray(value.variants)
      ? value.variants
          .map((entry) => parseVariant(entry, id))
          .filter((entry): entry is MenuItemVariant => entry !== null)
      : [],
    addons: Array.isArray(value.addons)
      ? value.addons
          .map((entry) => parseAddon(entry, id))
          .filter((entry): entry is MenuItemAddon => entry !== null)
      : [],
    availability: Array.isArray(value.availability)
      ? value.availability
          .map((entry) => parseAvailability(entry, id))
          .filter((entry): entry is MenuItemAvailability => entry !== null)
      : [],
  };
}

function parseMenu(value: unknown): MenuWithCategories | null {
  if (!isRecord(value)) return null;
  const id = toNonEmptyString(value.id);
  const businessId = toNonEmptyString(value.business_id);
  const name = toNonEmptyString(value.name);
  if (!id || !businessId || !name) return null;
  const categories: MenuWithCategories["categories"] = [];
  if (Array.isArray(value.categories)) {
    for (const entry of value.categories) {
      if (!isRecord(entry)) continue;
      const categoryId = toNonEmptyString(entry.id);
      const categoryName = toNonEmptyString(entry.name);
      if (!categoryId || !categoryName) continue;
      // Contrato ambiguo (is_available no read-model, is_active no
      // admin): categoria so e pedivel com flag boolean provada e sem
      // flag contraria. Inativa ou desconhecida nao aparece no
      // cardapio publico nem vende (fail-closed, sem decidir o
      // contrato do servidor).
      const categoryFlags = [entry.is_available, entry.is_active].filter(
        (flag) => flag !== undefined,
      );
      if (
        categoryFlags.length === 0 ||
        !categoryFlags.every((flag) => flag === true)
      ) {
        continue;
      }
      const categoryBase: MenuCategory = {
        id: categoryId,
        menu_id: toNonEmptyString(entry.menu_id) ?? id,
        name: categoryName,
        description: toNonEmptyString(entry.description),
        display_order: toCount(entry.display_order),
        is_available: true,
        created_at: toStringOrEmpty(entry.created_at),
        updated_at: toStringOrEmpty(entry.updated_at),
      };
      const category: MenuCategory & { items: MenuItemWithRelations[] } = {
        ...categoryBase,
        items: Array.isArray(entry.items)
          ? entry.items
              .map((item) => parseMenuItem(item, categoryId))
              .filter(
                (item): item is MenuItemWithRelations =>
                  // Item declarado em outra categoria e desconhecido
                  // nesta: nao vende pela categoria errada.
                  item !== null && item.category_id === categoryId,
              )
              .map((item) => ({ ...item, category: categoryBase }))
          : [],
      };
      categories.push(category);
    }
  }
  return {
    id,
    business_id: businessId,
    name,
    description: toNonEmptyString(value.description),
    is_active: toStrictBoolean(value.is_active),
    display_order: toCount(value.display_order),
    available_days: Array.isArray(value.available_days)
      ? value.available_days.filter(
          (day): day is number =>
            typeof day === "number" &&
            Number.isSafeInteger(day) &&
            day >= 0 &&
            day <= 6,
        )
      : undefined,
    available_start_time: toNonEmptyString(value.available_start_time),
    available_end_time: toNonEmptyString(value.available_end_time),
    created_at: toStringOrEmpty(value.created_at),
    updated_at: toStringOrEmpty(value.updated_at),
    categories,
  };
}

const DISCOUNT_TYPES: readonly DiscountType[] = [
  "percentage",
  "fixed_amount",
  "buy_x_get_y",
];

function parsePromotions(value: unknown): MenuPromotion[] {
  if (!Array.isArray(value)) return [];
  // Mesma janela do leitor SSOT (getActiveMenuPromotions): ativa e
  // is_active + valid_from <= agora <= valid_until. Sem a janela, promo
  // expirada/futura do payload virava "Promoções ativas" na vitrine.
  const now = Date.now();
  const promotions: MenuPromotion[] = [];
  for (const entry of value) {
    if (!isRecord(entry)) continue;
    const id = toNonEmptyString(entry.id);
    const businessId = toNonEmptyString(entry.business_id);
    const title = toNonEmptyString(entry.title);
    const discountValue = toFiniteNumber(entry.discount_value);
    const validFrom = toNonEmptyString(entry.valid_from);
    const validUntil = toNonEmptyString(entry.valid_until);
    const validFromMs = validFrom ? Date.parse(validFrom) : Number.NaN;
    const validUntilMs = validUntil ? Date.parse(validUntil) : Number.NaN;
    if (
      !id ||
      !businessId ||
      !title ||
      discountValue === undefined ||
      discountValue < 0 ||
      !DISCOUNT_TYPES.includes(entry.discount_type as DiscountType) ||
      (entry.discount_type === "percentage" && discountValue > 100) ||
      !validFrom ||
      !validUntil ||
      !Number.isFinite(validFromMs) ||
      !Number.isFinite(validUntilMs) ||
      validFromMs > now ||
      validUntilMs < now ||
      entry.is_active !== true
    ) {
      continue;
    }
    promotions.push({
      id,
      business_id: businessId,
      title,
      description: toNonEmptyString(entry.description),
      discount_type: entry.discount_type as DiscountType,
      discount_value: discountValue,
      rules: {},
      applicable_scope:
        entry.applicable_scope === "all" || entry.applicable_scope === "selected"
          ? entry.applicable_scope
          : toStringArray(entry.applicable_items).length > 0
            ? "selected"
            : "all",
      applicable_items: toStringArray(entry.applicable_items),
      valid_from: validFrom,
      valid_until: validUntil,
      is_active: true,
      created_at: toStringOrEmpty(entry.created_at),
      updated_at: toStringOrEmpty(entry.updated_at),
    });
  }
  return promotions;
}

function parseGastronomySnapshot(
  value: unknown,
): PublicGastronomySnapshot | null {
  if (!isRecord(value)) return null;
  const identity = parseIdentity(value.identity);
  const institutional = parseInstitutional(value.institutional);
  const seo = parseSeo(value.seo);
  if (!identity || !institutional || !seo || !isRecord(value.gastronomy)) {
    return null;
  }
  const gastronomy = value.gastronomy;
  const commerce = isRecord(gastronomy.commerce) ? gastronomy.commerce : null;
  const rawBusiness = isRecord(gastronomy.business) ? gastronomy.business : null;
  const businessDataId =
    (commerce ? toNonEmptyString(commerce.businessDataId) : undefined) ??
    (rawBusiness ? toNonEmptyString(rawBusiness.business_data_id) : undefined) ??
    identity.businessId ??
    undefined;
  if (!businessDataId) return null;

  const profile = parseGastronomyProfile(gastronomy.profile, businessDataId);
  const parsedBusiness = parseBusiness(gastronomy.business, institutional.name);
  if (!profile || !parsedBusiness) return null;

  const business: GastronomyBusiness = {
    ...parsedBusiness,
    business_data_id: businessDataId,
    gastronomy_profile: profile,
  };

  const menu = parseMenu(gastronomy.menu);
  const seoRecord = isRecord(value.seo) ? value.seo : {};

  return {
    identity,
    institutional,
    verticals: parseVerticals(value.verticals),
    gastronomy: {
      profile,
      business,
      menu,
      promotions: parsePromotions(gastronomy.promotions),
      hasUsefulMenuContent: toStrictBoolean(gastronomy.hasUsefulMenuContent),
      commerce: {
        businessDataId,
        deliveryEnabled: commerce
          ? toStrictBoolean(commerce.deliveryEnabled)
          : profile.delivery_enabled,
        takeoutEnabled: commerce
          ? toStrictBoolean(commerce.takeoutEnabled)
          : profile.takeout_enabled,
        dineInEnabled: commerce
          ? toStrictBoolean(commerce.dineInEnabled)
          : profile.dine_in_enabled,
        minimumOrder: commerce ? (toMoney(commerce.minimumOrder) ?? null) : null,
        deliveryFee: commerce ? (toMoney(commerce.deliveryFee) ?? null) : null,
        currency: "BRL",
      },
    },
    seo: {
      ...seo,
      canonicalGastronomyUrl:
        toPath(seoRecord.canonicalGastronomyUrl) ?? seo.canonical,
      canonicalBusinessUrl:
        toPath(seoRecord.canonicalBusinessUrl) ?? identity.canonicalBusinessUrl,
      shouldNoIndex: toStrictBoolean(seoRecord.shouldNoIndex),
    },
  };
}

/**
 * O snapshot é público e sai sem contato. Quem tem sessão lê o contato em
 * separado e junta aqui: a página nunca espera por ele para aparecer.
 */
export function attachAuthenticatedBusinessContact<
  TSnapshot extends PublicBusinessSnapshot | PublicGastronomySnapshot,
>(snapshot: TSnapshot, contact: EntityContact): TSnapshot {
  return {
    ...snapshot,
    institutional: {
      ...snapshot.institutional,
      ...contact,
      business: { ...snapshot.institutional.business, ...contact },
    },
  };
}

export class PublicSnapshotRpcService {
  /** Contato que a sessão atual pode ver. Só chamar com sessão aberta. */
  static getAuthenticatedBusinessContact(
    businessDataId: string,
  ): Promise<EntityContact> {
    return EntityContactService.getVisibleForEntity("business", businessDataId);
  }

  static async getBusinessSnapshotBySlug(
    params: PublicSlugRouteParams,
  ): Promise<PublicBusinessSnapshot | null> {
    try {
      const territorySlug = params.territorySlug || "_";
      const rpcParams = {
        p_state: params.state,
        p_city: params.city,
        p_district: territorySlug,
        p_slug: params.slug,
      };

      const { data, error } = await callRPC<unknown>(
        "get_public_business_snapshot_by_slug",
        rpcParams,
      );

      // Erro != ausente: falha RPC/PostgREST propaga (mesmo contrato do
      // snapshot gastronomia); null fica só para ausência confirmada.
      if (error) {
        logger.warn("[PublicSnapshotRpcService] business snapshot RPC failed", error);
        throw error;
      }
      if (!data) return null;

      const snapshot = parseBusinessSnapshot(data);
      if (!snapshot) {
        logger.warn("[PublicSnapshotRpcService] Invalid business snapshot payload");
        return null;
      }

      return snapshot;
    } catch (error) {
      logger.warn("[PublicSnapshotRpcService] business snapshot RPC failed", error);
      throw error instanceof Error
        ? error
        : new Error("Não foi possível carregar a empresa pública.");
    }
  }

  static async getGastronomySnapshotBySlug(
    params: PublicSlugRouteParams,
  ): Promise<PublicGastronomySnapshot | null> {
    try {
      const territorySlug = params.territorySlug || "_";
      const rpcParams = {
        p_state: params.state,
        p_city: params.city,
        p_district: territorySlug,
        p_slug: params.slug,
      };

      const { data, error } = await callRPC<unknown>(
        "get_public_gastronomy_snapshot_by_slug",
        rpcParams,
      );

      if (error) {
        logger.warn("[PublicSnapshotRpcService] gastronomy snapshot RPC failed", error);
        throw error;
      }

      if (!data) return null;

      const snapshot = parseGastronomySnapshot(data);
      if (!snapshot) {
        logger.warn("[PublicSnapshotRpcService] Invalid gastronomy snapshot payload");
        return null;
      }

      // Delivery declarado no business (modos) sem profile: nao inventa
      // commerce, mas mantem a promessa institucional coerente.
      const withDelivery =
        !snapshot.gastronomy.profile.delivery_enabled &&
        snapshot.institutional.business.modos_atendimento.includes("delivery")
          ? {
              ...snapshot,
              gastronomy: {
                ...snapshot.gastronomy,
                profile: {
                  ...snapshot.gastronomy.profile,
                  delivery_enabled: true,
                },
              },
            }
          : snapshot;

      return withDelivery;
    } catch (error) {
      logger.warn("[PublicSnapshotRpcService] gastronomy snapshot RPC failed", error);
      throw error instanceof Error
        ? error
        : new Error("Não foi possível carregar o cardápio público.");
    }
  }
}
