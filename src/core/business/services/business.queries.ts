import { extractErrorMessage } from "@/shared/utils/friendlyError";
/**
 *  BUSINESS QUERIES — Leitura de dados
 *
 * Responsabilidade única: todas as operações de consulta (SELECT)
 * - Sem escritas (INSERT/UPDATE/DELETE)
 * - Sem lógica de negócio complexa
 * - Mapeamento de dados via business.mappers
 */

import { supabase } from "@/integrations/supabase";
import { resolveMediaAssetSource } from "@/shared/media/mediaAssetReference";
import { logger } from "@/shared/utils/logger";
import { LocationHierarchyReadService } from "@/core/location";
import { applyTerritoryFilter } from "@/core/location/utils";
import { profileService } from "@/core/profiles/services/ProfileService";
import { EntityContactService } from "@/core/contact";
import {
  buildSafeILikePattern,
  buildSafeOrILikeFilter,
} from "@/shared/utils/sqlSanitization";
import {
  isValidBusinessId,
  isValidPageParam,
  isValidPageSize,
  isValidSlug,
} from "./validators";
import { mapBusinessDataToBusiness } from "./business.mappers";
import type {
  Business,
  BusinessFilters,
  BusinessDataWithProfiles,
  BusinessHours,
  Product,
} from "../types";
import { normalizeBusinessHours } from "../utils/openingHoursHelpers";

function parseOpeningHours(value: unknown): BusinessHours | undefined {
  return normalizeBusinessHours(value);
}
import type { TerritoryFilter } from "@/core/location/types";
import {
  businessCatalogService,
  type BusinessCatalogItem,
} from "./businessCatalogService";
import {
  listBusinessGalleryPhotos,
  toPublicGalleryImageUrls,
} from "./businessGallery.read";
import {
  PUBLIC_BUSINESS_ROLES,
  PUBLIC_BUSINESS_STATUS,
} from "../constants/businessVisibility";
import { normalizeNearbyRating } from "@/core/nearby/utils/nearbyRating";

interface QueryError {
  message?: string | null;
}

interface QueryArrayResult<TRow> {
  data: TRow[] | null;
  error: QueryError | null;
  count?: number | null;
}

interface QuerySingleResult<TRow> {
  data: TRow | null;
  error: QueryError | null;
  count?: number | null;
}

interface QueryBuilder<TRow> extends PromiseLike<QueryArrayResult<TRow>> {
  select: (
    columns?: string,
    options?: { count?: "exact"; head?: boolean },
  ) => QueryBuilder<TRow>;
  eq: (column: string, value: unknown) => QueryBuilder<TRow>;
  in: (column: string, values: unknown[]) => QueryBuilder<TRow>;
  ilike: (column: string, pattern: string) => QueryBuilder<TRow>;
  order: (
    column: string,
    options?: { ascending?: boolean },
  ) => QueryBuilder<TRow>;
  range: (from: number, to: number) => QueryBuilder<TRow>;
  maybeSingle: () => Promise<QuerySingleResult<TRow>>;
  limit: (value: number) => QueryBuilder<TRow>;
  neq: (column: string, value: unknown) => QueryBuilder<TRow>;
}

interface BusinessQueriesDbClient {
  from: <TRow = never>(table: string) => QueryBuilder<TRow>;
}

export class BusinessNotFoundError extends Error {
  constructor(message = "Empresa não encontrada") {
    super(message);
    this.name = "BusinessNotFoundError";
  }
}

/**
 * ID malformado (não-UUID) prova que a empresa não existe — não é falha
 * transitória de leitura. Subclasse de BusinessNotFoundError para as
 * superfícies públicas (catálogo) caírem em "indisponível" sem retry inútil,
 * mantendo nome/mensagem próprios para quem precisa distinguir.
 */
export class BusinessInvalidIdError extends BusinessNotFoundError {
  constructor() {
    super("ID de empresa inválido");
    this.name = "BusinessInvalidIdError";
  }
}


interface BusinessCommunityLinkEligibilityRow {
  id: string;
  status: string | null;
}

const businessQueriesDb = supabase as unknown as BusinessQueriesDbClient;

// Keep the public list projection explicit. `public_business_search.*` also
// includes a correlated gastronomy flag that is not used by this surface and
// can force territorial queries past the PostgREST statement timeout.
const PUBLIC_BUSINESS_LIST_SELECT = `
  id,
  profile_id,
  business_name,
  slug,
  category,
  description,
  location_id,
  address_id,
  status,
  is_premium,
  is_verified,
  rating,
  recommendations_count,
  business_role,
  opening_hours,
  metadata,
  created_at,
  updated_at,
  address:addresses!address_id(
    id,
    street,
    number,
    complement,
    postal_code,
    latitude,
    longitude
  ),
  location:locations!location_id(
    id,
    name,
    full_name,
    geographic_path,
    canonical_lat,
    canonical_lng
  )
`;

// Business mappers only consume this canonical subset from related address and
// location rows. Keeping the relationship projection explicit avoids pulling
// heavy territorial columns such as boundary/metadata into list/detail reads.
const BUSINESS_CANONICAL_RELATIONS_SELECT = `
  address:addresses!address_id(
    street,
    number,
    complement,
    postal_code,
    latitude,
    longitude
  ),
  location:locations!location_id(
    name,
    full_name,
    type,
    geographic_path,
    canonical_lat,
    canonical_lng
  )
`;

export async function getLaunchVisibleBusinessProfileIds(
  profileIds: readonly string[],
): Promise<Set<string>> {
  const uniqueProfileIds = [...new Set(profileIds.filter(Boolean))];
  if (uniqueProfileIds.length === 0) return new Set();

  const { data, error } = await supabase
    .from("public_business_search")
    .select("profile_id")
    .in("profile_id", uniqueProfileIds)
    .in("business_role", [...PUBLIC_BUSINESS_ROLES]);
  if (error) {
    logger.error(
      "[BusinessQueries] launch-visible profile lookup failed",
      error,
    );
    throw error;
  }

  return new Set(
    (data ?? [])
      .map((row) => row.profile_id)
      .filter((profileId): profileId is string => Boolean(profileId)),
  );
}

/**
 * Buscar empresas com paginação (para infinite scroll)
 * FASE 1 IA: Usa public_business_search (view pública segura)
 */
export async function getBusinessesList(
  params: {
    pageParam?: number;
    category?: string;
    searchQuery?: string;
    sortBy?: BusinessFilters["sortBy"];
    pageSize?: number;
    filter?: TerritoryFilter;
  } = {},
): Promise<{ businesses: Business[]; nextPage?: number }> {
  const {
    pageParam = 0,
    category,
    searchQuery,
    sortBy,
    pageSize = 12,
    filter,
  } = params;

  // Validação
  if (!isValidPageParam(pageParam)) {
    logger.warn("Invalid pageParam provided to getBusinessesList", {
      pageParam,
    });
    return { businesses: [], nextPage: undefined };
  }

  if (!isValidPageSize(pageSize)) {
    logger.warn("Invalid pageSize provided to getBusinessesList", { pageSize });
    return { businesses: [], nextPage: undefined };
  }

  // Busca textual pelo SSOT dos buckets federados (onda 305B): variante
  // sem acento ("farmacia" casa "Farmácia") sobre nome/categoria/
  // descrição/bairro. Termo presente mas impesquisável ("%%%") falha
  // fechado sem consultar — nunca lista tudo como se tivesse casado.
  const searchFilter = searchQuery?.trim()
    ? buildSafeOrILikeFilter(
        [
          "business_name",
          "category",
          "description",
          "metadata->>neighborhood",
        ],
        searchQuery,
      )
    : null;
  if (searchQuery?.trim() && !searchFilter) {
    return { businesses: [], nextPage: undefined };
  }

  try {
    // A consulta real é a única verificação de acesso à view canônica.
    let query = supabase
      .from("public_business_search")
      .select(PUBLIC_BUSINESS_LIST_SELECT)
      .in("business_role", [...PUBLIC_BUSINESS_ROLES]);

    // Aplicar filtros
    if (category && category !== "todos") {
      query = (
        query as unknown as {
          eq: (field: string, value: string) => typeof query;
        }
      ).eq("category", category);
    }

    if (searchFilter) {
      query = (
        query as unknown as { or: (condition: string) => typeof query }
      ).or(searchFilter);
    }

    // Hierárquico - resolve descendentes pelo owner canônico de Location.
    let resolvedFilter = filter;
    if (filter?.scope === "location") {
      const descendantIds =
        await LocationHierarchyReadService.getDescendantIds(filter.location_id);

      if (descendantIds.length > 0) {
        resolvedFilter = { scope: "group", location_ids: descendantIds };
      }
    }

    if (resolvedFilter) {
      applyTerritoryFilter(
        query as unknown as {
          eq: (field: string, value: string) => unknown;
          in: (field: string, values: string[]) => unknown;
        },
        resolvedFilter,
      );
    }

    query = (
      query as unknown as {
        order: (field: string, opts: { ascending: boolean }) => typeof query;
      }
    ).order("is_premium", { ascending: false });

    switch (sortBy) {
      case "recommendations_count":
        query = (
          query as unknown as {
            order: (
              field: string,
              opts: { ascending: boolean },
            ) => typeof query;
          }
        )
          .order("recommendations_count", { ascending: false })
          .order("rating", { ascending: false });
        break;
      case "name":
        query = (
          query as unknown as {
            order: (
              field: string,
              opts: { ascending: boolean },
            ) => typeof query;
          }
        ).order("business_name", { ascending: true });
        break;
      case "created_at":
        query = (
          query as unknown as {
            order: (
              field: string,
              opts: { ascending: boolean },
            ) => typeof query;
          }
        ).order("created_at", { ascending: false });
        break;
      case "rating":
      default:
        query = (
          query as unknown as {
            order: (
              field: string,
              opts: { ascending: boolean },
            ) => typeof query;
          }
        ).order("rating", { ascending: false });
        break;
    }

    // A tie-breaker by unique profile ID makes ordering deterministic for
    // equal ratings/names and avoids overlapping offset pages.
    query = (
      query as unknown as {
        order: (field: string, opts: { ascending: boolean }) => typeof query;
      }
    ).order("profile_id", { ascending: true });

    query = query.range(
      pageParam * pageSize,
      (pageParam + 1) * pageSize - 1,
    );

    const { data, error } = await query;

    if (error) throw error;

    // Fetch profiles
    const profileIds =
      ((data as Array<{ profile_id: string }>) || [])
        .map((d) => d.profile_id)
        .filter(Boolean) || [];
    const profilesMap = new Map<string, { id: string; name: string }>();

    if (profileIds.length > 0) {
      const profilesData = await profileService.getProfilesByIds(profileIds);
      profilesData.forEach((p: { id: string; name: string }) =>
        profilesMap.set(p.id, p),
      );
    }

    const businesses = ((data as BusinessDataWithProfiles[]) || []).map((d) =>
      mapBusinessDataToBusiness({
        ...d,
        profiles: profilesMap.get(d.profile_id) || {
          id: d.profile_id,
          name:
            (d as unknown as { business_name?: string }).business_name ||
            "Empresa",
        },
      } as BusinessDataWithProfiles),
    );

    return {
      businesses,
      nextPage:
        data && (data as unknown[]).length === pageSize
          ? pageParam + 1
          : undefined,
    };
  } catch (error) {
    const message = extractErrorMessage(error);
    logger.error("Error in getBusinessesList:", message);
    throw error;
  }
}

/**
 * Buscar empresa por ID
 * ETAPA 9: Carrega relações canônicas
 */
export async function getBusinessById(id: string): Promise<Business> {
  // Validação
  if (!isValidBusinessId(id)) {
    throw new BusinessInvalidIdError();
  }

  try {
    const { data, error } = await supabase
      .from("business_data")
      .select(
        `
        *,
        profiles(id, name, avatar_url, bio),
        ${BUSINESS_CANONICAL_RELATIONS_SELECT}
      `,
      )
      .eq("profile_id", id)
      .maybeSingle();

    if (error) throw error;
    if (!data) throw new BusinessNotFoundError();

    const business = mapBusinessDataToBusiness(
      data as BusinessDataWithProfiles,
    );
    const contact = business.business_data_id
      ? await EntityContactService.getVisibleForEntity(
          "business",
          business.business_data_id,
        )
      : {};
    return { ...business, ...contact };
  } catch (error) {
    if (error instanceof BusinessNotFoundError) throw error;
    const message = extractErrorMessage(error);
    throw new Error(`Erro ao buscar empresa: ${message}`);
  }
}

/**
 * Buscar business_data.id pelo profile_id da empresa
 */
export async function getBusinessDataIdByProfileId(
  profileId: string,
): Promise<string | null> {
  if (!isValidBusinessId(profileId)) {
    return null;
  }

  try {
    const { data, error } = await supabase
      .from("business_data")
      .select("id, business_role, updated_at")
      .eq("profile_id", profileId)
      .in("business_role", [...PUBLIC_BUSINESS_ROLES])
      .order("updated_at", { ascending: false })
      .limit(1);

    if (error) throw error;

    const rows = (data as Array<{ id?: string }> | null) ?? [];
    return rows[0]?.id ?? null;
  } catch (error) {
    logger.error("Error in getBusinessDataIdByProfileId:", error);
    throw error;
  }
}

/**
 * Verifica elegibilidade publica para vinculo com Comunidade Local.
 *
 * community_entity_links usa business_data.id como entity_id. Nao reutilizar
 * getBusinessById aqui porque ele resolve por profile_id.
 */
export async function isBusinessCommunityLinkEligibleByDataId(
  businessDataId: string,
): Promise<boolean> {
  if (!isValidBusinessId(businessDataId)) {
    return false;
  }

  try {
    const { data, error } = await businessQueriesDb
      .from<BusinessCommunityLinkEligibilityRow>("business_data")
      .select("id, status")
      .eq("id", businessDataId)
      .eq("status", PUBLIC_BUSINESS_STATUS)
      .maybeSingle();

    if (error) {
      // Erro de leitura NÃO é inelegibilidade: propaga (fail-closed no
      // consumidor, que não escreve sem verificação). Ausência real
      // (data null) e id inválido continuam `false`.
      logger.warn("Error checking business community link eligibility", {
        businessDataId,
        error,
      });
      throw error;
    }

    return Boolean(data?.id);
  } catch (error) {
    logger.error("Error in isBusinessCommunityLinkEligibleByDataId:", error);
    throw error;
  }
}

/**
 * Buscar empresa por slug
 */
export async function getBusinessBySlug(slug: string): Promise<{
  id: string;
  slug: string;
  name: string;
  is_premium?: boolean;
} | null> {
  // Validação
  if (!isValidSlug(slug)) {
    logger.warn("Invalid slug provided to getBusinessBySlug", { slug });
    return null;
  }

  try {
    const { data, error } = await supabase
      .from("business_data")
      .select("id, profile_id, slug, business_name, is_premium")
      .eq("slug", slug)
      .eq("status", PUBLIC_BUSINESS_STATUS)
      .maybeSingle();

    if (error) throw error;

    if (!data) return null;

    const typedData = data as {
      id?: string;
      profile_id?: string;
      slug: string;
      business_name?: string;
      is_premium?: boolean;
    };

    return {
      id: typedData.profile_id || typedData.id || "",
      slug: typedData.slug,
      name: typedData.business_name || "",
      is_premium: typedData.is_premium,
    };
  } catch (error) {
    logger.error("Error in getBusinessBySlug:", error);
    throw error;
  }
}

export { checkSlugExists, listCanonicalSlugsByPrefix } from "./business.slug-queries";

/**
 * Buscar businesses por IDs (para uso em serviços agregadores)
 * FASE 1 IA: Usa public_business_search (view pública segura)
 */
export async function getBusinessesByIds(ids: string[]): Promise<
  Array<{
    id: string;
    name: string;
    category: string;
    slug?: string;
    neighborhood?: string;
    city?: string;
    logo?: string;
    rating?: number;
    verified?: boolean;
    is_premium?: boolean;
    geographic_path?: string | null;
    description?: string;
    /** Só presente com expediente provado; ausente = desconhecido. */
    horario_funcionamento?: BusinessHours;
  }>
> {
  if (ids.length === 0) return [];

  try {
    const { data, error } = await supabase
      .from("public_business_search")
      .select(
        `
        profile_id,
        business_name,
        category,
        slug,
        description,
        rating,
        is_premium,
        is_verified,
        opening_hours,
        metadata,
        location:locations!public_business_search_location_id_fkey(
          geographic_path
        )
      `,
      )
      .in("profile_id", ids)
      .in("business_role", [...PUBLIC_BUSINESS_ROLES]);

    if (error) throw error;
    // Payload nulo/não-array sem erro é leitura sem prova, não vazio provado.
    if (!Array.isArray(data)) {
      throw new Error("Resposta invalida ao buscar empresas por IDs");
    }

    const provenText = (value: unknown): string | undefined =>
      typeof value === "string" && value.trim() ? value : undefined;

    return (data as unknown[]).flatMap((b: unknown) => {
      const typed = (b ?? {}) as {
        profile_id?: unknown;
        business_name?: unknown;
        category?: unknown;
        slug?: unknown;
        metadata?: {
          neighborhood?: unknown;
          city?: unknown;
          logo_url?: unknown;
        } | null;
        rating?: unknown;
        is_verified?: unknown;
        is_premium?: unknown;
        location?: { geographic_path?: unknown } | null;
        description?: unknown;
        opening_hours?: unknown;
      };

      // Sem identidade provada não nasce empresa de id/nome vazios.
      const id = provenText(typed.profile_id);
      const name = provenText(typed.business_name);
      if (!id || !name) return [];

      return [
        {
          id,
          name,
          category: provenText(typed.category) ?? "",
          slug: provenText(typed.slug),
          neighborhood: provenText(typed.metadata?.neighborhood),
          city: provenText(typed.metadata?.city),
          logo: provenText(typed.metadata?.logo_url),
          // SSOT de rating: inválido vira 0 = sem avaliações, nunca cru.
          rating: normalizeNearbyRating(
            typeof typed.rating === "number" ? typed.rating : null,
          ),
          // Selo/premium só com `true` provado ("false"/1/{} não concedem).
          verified: typed.is_verified === true,
          is_premium: typed.is_premium === true,
          geographic_path: provenText(typed.location?.geographic_path) ?? null,
          description: provenText(typed.description),
          horario_funcionamento: parseOpeningHours(typed.opening_hours),
        },
      ];
    });
  } catch (error) {
    logger.error("Error getting businesses by IDs", error as Error, { ids });
    throw error;
  }
}

/**
 * Buscar businesses por nome (para autocomplete/menções)
 */
export async function searchBusinessesByName(
  query: string,
  limit = 5,
): Promise<Array<{ id: string; name: string; category: string }>> {
  if (query.length < 2) return [];

  try {
    // SSOT acento-insensível (onda 310B): ilike cru não casava
    // "farmacia" com "Farmácia" no autocomplete de menções, ao
    // contrário do lado profissionais (299B). Impesquisável -> null
    // -> vazio sem consultar, nunca lista tudo.
    const searchPattern = buildSafeILikePattern(query);
    if (!searchPattern) return [];

    const { data, error } = await supabase
      .from("business_data")
      .select("profile_id, business_name, category")
      .eq("status", PUBLIC_BUSINESS_STATUS)
      .ilike("business_name", searchPattern)
      .limit(limit);

    if (error) {
      // Erro != vazio (onda 289B): [] aqui afirmava "nenhuma empresa"
      // no autocomplete de mencoes em falha real. Quem chama decide.
      logger.error("Error searching businesses by name", error, { query });
      throw error;
    }

    return ((data as unknown[]) || []).map((b: unknown) => {
      const typed = b as {
        profile_id?: string;
        business_name?: string;
        category?: string;
      };
      return {
        id: typed.profile_id || "",
        name: typed.business_name || "",
        category: typed.category || "",
      };
    });
  } catch (error) {
    logger.error("Error searching businesses by name", error as Error, {
      query,
    });
    throw error;
  }
}

/**
 * Projecao publica pura do item tipado do catalogo (sem remapear coluna
 * de banco: destaque/promocao/preco promocional/estoque ja vem traduzidos
 * da fonte unica). Preco ausente continua null (null != 0) e preco
 * promocional 0 provado continua 0; ausente vira undefined.
 */
export function toPublicProduct(
  item: BusinessCatalogItem,
  profileId: string,
): Product {
  return {
    id: item.id,
    profile_id: profileId,
    name: item.name,
    description: item.description,
    price: item.price,
    promotional_price: item.promotionalPrice ?? undefined,
    image_url: resolveMediaAssetSource(item.image) ?? undefined,
    category: item.category,
    stock: item.stock ?? undefined,
    active: item.active,
    featured: item.featured,
    promotion: item.promotion,
    created_at: item.createdAt,
  };
}

/**
 * Produtos publicos de uma empresa (profile_id), mais recentes primeiro,
 * inativos preservados (quem exibe decide). Delega a fonte tipada unica
 * do catalogo (businessCatalogService.listProducts); nao manter
 * query/mapper paralelo aqui. Erro propaga (erro != vazio).
 */
export async function getProducts(businessId: string): Promise<Product[]> {
  if (!isValidBusinessId(businessId)) {
    throw new BusinessInvalidIdError();
  }
  try {
    const items = await businessCatalogService.listProducts(businessId);
    return items.map((item) => toPublicProduct(item, businessId));
  } catch (error) {
    const message = extractErrorMessage(error);
    throw new Error(`Erro ao buscar produtos: ${message}`);
  }
}

/**
 * Pagina da vitrine publica de produtos (so ativos, destaque >
 * categoria > nome). Delega a fonte tipada unica do catalogo
 * (businessCatalogService.listProductsPage). Erro propaga.
 */
export async function getProductsPage(
  businessId: string,
  page: number,
  pageSize: number,
): Promise<Product[]> {
  if (!isValidBusinessId(businessId)) {
    throw new BusinessInvalidIdError();
  }
  if (!isValidPageParam(page)) {
    throw new Error("Número de página inválido");
  }
  if (!isValidPageSize(pageSize)) {
    throw new Error("Tamanho de página inválido");
  }
  try {
    const items = await businessCatalogService.listProductsPage(
      businessId,
      page,
      pageSize,
    );
    return items.map((item) => toPublicProduct(item, businessId));
  } catch (error) {
    throw new Error(
      `Erro ao buscar página de produtos: ${extractErrorMessage(error)}`,
    );
  }
}

/**
 * Servicos publicos de uma empresa (profile_id).
 * Delega a fonte tipada unica do catalogo (businessCatalogService);
 * nao manter query/mapper paralelo aqui. Erro propaga (erro != vazio).
 */
export async function getServices(
  profileId: string,
): Promise<BusinessCatalogItem[]> {
  try {
    return await businessCatalogService.listServices(profileId);
  } catch (error) {
    logger.error("Error fetching business services:", error);
    throw error;
  }
}

/**
 * Buscar empresas similares (mesma categoria)
 */
export async function getSimilarBusinesses(
  profileId: string,
  category: string,
  limit = 5,
): Promise<Partial<Business>[]> {
  try {
    const { data, error } = await supabase
      .from("public_business_search")
      .select(
        `
        profile_id,
        business_name,
        category,
        slug,
        is_verified,
        is_premium
      `,
      )
      .eq("category", category)
      .eq("status", PUBLIC_BUSINESS_STATUS)
      .in("business_role", [...PUBLIC_BUSINESS_ROLES])
      .neq("profile_id", profileId)
      .limit(limit);

    if (error) {
      logger.error("Error fetching similar businesses:", error);
      throw error;
    }

    return ((data as unknown[]) || []).map((item: unknown) => {
      const typed = item as {
        profile_id?: string;
        business_name?: string;
        category?: string;
        slug?: string;
        is_verified?: boolean;
        is_premium?: boolean;
      };

      return {
        id: typed.profile_id,
        name: typed.business_name,
        slug: typed.slug,
        category: typed.category,
        is_premium: typed.is_premium === true,
        is_verified: typed.is_verified === true,
      } as Partial<Business>;
    });
  } catch (error) {
    logger.error("Error in getSimilarBusinesses:", error);
    throw error;
  }
}

/**
 * Galeria publica (URLs, destaque primeiro).
 * Leitura delega a fonte tipada unica (businessGallery.read), a mesma da
 * gestao; aqui fica so a resolucao de identidade: tenta o id recebido e,
 * se vazio, resolve profile_id -> business_data.id (FK real da galeria).
 * Erro propaga (erro != vazio); vazio genuino continua [].
 */
export async function getGallery(businessId: string): Promise<string[]> {
  try {
    const directImages = toPublicGalleryImageUrls(
      await listBusinessGalleryPhotos(businessId),
    );
    if (directImages.length > 0) {
      return directImages;
    }

    const businessDataId = await getBusinessDataIdByProfileId(businessId);
    if (!businessDataId || businessDataId === businessId) {
      return [];
    }

    return toPublicGalleryImageUrls(
      await listBusinessGalleryPhotos(businessDataId),
    );
  } catch (error) {
    logger.error("Error in getGallery:", error);
    throw error;
  }
}
