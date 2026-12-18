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
import { logger } from "@/shared/utils/logger";
import { LocationHierarchyReadService } from "@/core/location";
import { applyTerritoryFilter } from "@/core/location/utils";
import { profileService } from "@/core/profiles/services/ProfileService";
import { EntityContactService } from "@/core/contact";
import { sanitizeForILike } from "@/shared/utils/sqlSanitization";
import {
  buildRelatedPage,
  normalizeRelatedPageSize,
  type RelatedPage,
} from "@/shared/utils/relatedPagination";
import {
  isValidBusinessId,
  isValidPageParam,
  isValidPageSize,
  sanitizeSearchQuery,
  isValidSlug,
} from "./validators";
import { mapBusinessDataToBusiness } from "./business.mappers";
import type {
  Business,
  BusinessFilters,
  BusinessDataWithProfiles,
  Product,
} from "../types";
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
  or: (filters: string) => QueryBuilder<TRow>;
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
  constructor() {
    super("Empresa não encontrada");
    this.name = "BusinessNotFoundError";
  }
}

<<<<<<< ours
=======
/** Linha real de `business_services` (SSOT: types.generated). */
export interface BusinessServiceRow {
  id: string;
  business_id: string;
  name: string;
  description: string | null;
  price: number | null;
  duration: number | null;
  is_active: boolean;
  created_at: string;
}

>>>>>>> theirs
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
  opening_hours,
  business_role,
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

    if (searchQuery?.trim()) {
      const sanitized = sanitizeSearchQuery(searchQuery);
      if (sanitized) {
        const safeQuery = sanitizeForILike(sanitized);
        if (safeQuery) {
          query = (
            query as unknown as { or: (condition: string) => typeof query }
          ).or(
            `business_name.ilike.%${safeQuery}%,category.ilike.%${safeQuery}%,metadata->>neighborhood.ilike.%${safeQuery}%`,
          );
        }
      }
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
    throw new Error("ID de empresa inválido");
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
      logger.warn("Error checking business community link eligibility", {
        businessDataId,
        error,
      });
      return false;
    }

    return Boolean(data?.id);
  } catch (error) {
    logger.error("Error in isBusinessCommunityLinkEligibleByDataId:", error);
    return false;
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
        metadata,
        location:locations!public_business_search_location_id_fkey(
          geographic_path
        )
      `,
      )
      .in("profile_id", ids)
      .in("business_role", [...PUBLIC_BUSINESS_ROLES]);

    if (error) throw error;

    return ((data as unknown[]) || []).map((b: unknown) => {
      const typed = b as {
        profile_id?: string;
        business_name?: string;
        category?: string;
        slug?: string;
        metadata?: {
          neighborhood?: string;
          city?: string;
          logo_url?: string;
        };
        rating?: number;
        is_verified?: boolean;
        is_premium?: boolean;
        location?: { geographic_path?: string | null } | null;
        description?: string;
      };

      return {
        id: typed.profile_id || "",
        name: typed.business_name || "",
        category: typed.category || "",
        slug: typed.slug,
        neighborhood: typed.metadata?.neighborhood,
        city: typed.metadata?.city,
        logo: typed.metadata?.logo_url || undefined,
        rating: typeof typed.rating === "number" ? typed.rating : 0,
        verified: Boolean(typed.is_verified),
        is_premium: Boolean(typed.is_premium),
        geographic_path: typed.location?.geographic_path ?? null,
        description: typed.description || undefined,
      };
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
    const sanitized = sanitizeSearchQuery(query);
    if (!sanitized) return [];

    const sanitizedQuery = sanitizeForILike(sanitized);
    if (!sanitizedQuery) return [];

    const { data, error } = await supabase
      .from("business_data")
      .select("profile_id, business_name, category")
      .eq("status", PUBLIC_BUSINESS_STATUS)
      .ilike("business_name", `%${sanitizedQuery}%`)
      .limit(limit);

    if (error) {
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
<<<<<<< ours
 * Projecao publica pura do item tipado do catalogo (sem remapear coluna
 * de banco: destaque/promocao/preco promocional/estoque ja vem traduzidos
 * da fonte unica). Semantica legada preservada: preco ausente vira 0 no
 * contrato Product e preco promocional 0/ausente vira undefined.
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
    price: item.price ?? 0,
    promotional_price: item.promotionalPrice || undefined,
    image_url: item.image || undefined,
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
=======
 * Obter produtos ativos de uma empresa (vitrine pública).
 *
 * O filtro `ativo` é no servidor: filtrar no cliente depois da leitura
 * deixava produtos inativos ocuparem o teto de linhas do PostgREST e
 * empurravam ativos para fora da resposta (vitrine vazia falsa). A
 * leitura é exaustiva em faixas pelo mesmo motivo — sem `range`, o
 * corte no teto é silencioso. `id` desempata `created_at` para a
 * ordem entre faixas ser total e estável.
>>>>>>> theirs
 */
export async function getProducts(businessId: string): Promise<Product[]> {
  if (!isValidBusinessId(businessId)) {
    throw new Error("ID de empresa inválido");
  }
  try {
<<<<<<< ours
    const items = await businessCatalogService.listProducts(businessId);
    return items.map((item) => toPublicProduct(item, businessId));
=======
    const products: Product[] = [];
    const rangeSize = 500;
    for (let from = 0; ; from += rangeSize) {
      const { data, error } = await businessQueriesDb
        .from<ProductRecord>("business_products")
        .select("*")
        .eq("profile_id", businessId)
        .eq("ativo", true)
        .order("created_at", { ascending: false })
        .order("id", { ascending: true })
        .range(from, from + rangeSize - 1);

      if (error) throw error;

      const rows = data ?? [];
      products.push(...rows.map(mapProductRecordToProduct));
      if (rows.length < rangeSize) break;
    }

    return products;
>>>>>>> theirs
  } catch (error) {
    const message = extractErrorMessage(error);
    throw new Error(`Erro ao buscar produtos: ${message}`);
  }
}

export interface ProductsPageFilters {
  /** Termo livre; cada palavra precisa casar nome, descrição ou categoria. */
  search?: string;
  /** Categoria exata (case-insensitive); "geral" = sem categoria ou "geral". */
  category?: string;
}

/**
<<<<<<< ours
 * Pagina da vitrine publica de produtos (so ativos, destaque >
 * categoria > nome). Delega a fonte tipada unica do catalogo
 * (businessCatalogService.listProductsPage). Erro propaga.
=======
 * Buscar página de produtos ativos.
 *
 * Busca/categoria filtram no servidor, antes da paginação: filtrar só
 * as páginas já carregadas no cliente devolve "nenhum item" para item
 * que existe numa página ainda não buscada (vazio falso).
>>>>>>> theirs
 */
export async function getProductsPage(
  businessId: string,
  page: number,
  pageSize: number,
  filters: ProductsPageFilters = {},
): Promise<Product[]> {
  if (!isValidBusinessId(businessId)) {
    throw new Error("ID de empresa inválido");
  }
  if (!isValidPageParam(page)) {
    throw new Error("Número de página inválido");
  }
  if (!isValidPageSize(pageSize)) {
    throw new Error("Tamanho de página inválido");
  }
<<<<<<< ours
  try {
    const items = await businessCatalogService.listProductsPage(
      businessId,
      page,
      pageSize,
    );
    return items.map((item) => toPublicProduct(item, businessId));
  } catch (error) {
=======

  const from = page * pageSize;
  const to = from + pageSize - 1;

  let query = businessQueriesDb
    .from<ProductRecord>("business_products")
    .select("*")
    .eq("profile_id", businessId)
    .eq("ativo", true);

  const category = filters.category?.trim();
  if (category && category !== "todas") {
    query =
      category === "geral"
        ? query.or("categoria.is.null,categoria.ilike.geral")
        : query.ilike(
            "categoria",
            category.replace(/[%_\\]/g, (char) => `\\${char}`),
          );
  }

  // sanitizeForILike tira (),%_\ que quebrariam a sintaxe do or() do
  // PostgREST; termo que sobra vazio não vira filtro (nem erro).
  const terms = (filters.search ?? "")
    .split(/\s+/)
    .map((term) => sanitizeForILike(term))
    .filter(Boolean);
  for (const term of terms) {
    query = query.or(
      `nome.ilike.%${term}%,descricao.ilike.%${term}%,categoria.ilike.%${term}%`,
    );
  }

  const { data, error } = await query
    .order("destaque", { ascending: false })
    .order("categoria", { ascending: true })
    .order("nome", { ascending: true })
    // Ordem total: sem desempate, itens com destaque/categoria/nome
    // iguais podem duplicar ou pular entre páginas offset.
    .order("id", { ascending: true })
    .range(from, to);

  if (error) {
>>>>>>> theirs
    throw new Error(
      `Erro ao buscar página de produtos: ${extractErrorMessage(error)}`,
    );
  }
}

/**
<<<<<<< ours
 * Servicos publicos de uma empresa (profile_id).
 * Delega a fonte tipada unica do catalogo (businessCatalogService);
 * nao manter query/mapper paralelo aqui. Erro propaga (erro != vazio).
=======
 * Categorias dos produtos ativos, para os chips do catálogo público.
 * Leitura exaustiva em faixas: derivar das páginas carregadas esconde
 * categoria que só aparece depois da primeira página. Sem categoria
 * (null/vazia) vira "geral", mesmo rótulo do mapeamento do item.
 */
export async function getProductCategories(
  businessId: string,
): Promise<string[]> {
  if (!isValidBusinessId(businessId)) {
    throw new Error("ID de empresa inválido");
  }

  const categories = new Set<string>();
  const rangeSize = 500;
  for (let from = 0; ; from += rangeSize) {
    const { data, error } = await businessQueriesDb
      .from<{ categoria: string | null }>("business_products")
      .select("categoria")
      .eq("profile_id", businessId)
      .eq("ativo", true)
      .order("categoria", { ascending: true })
      .range(from, from + rangeSize - 1);

    if (error) {
      throw new Error(
        `Erro ao buscar categorias de produtos: ${extractErrorMessage(error)}`,
      );
    }

    const rows = data ?? [];
    for (const row of rows) {
      categories.add(row.categoria?.trim() || "geral");
    }
    if (rows.length < rangeSize) break;
  }

  return [...categories].sort((a, b) => a.localeCompare(b, "pt-BR"));
}

/**
<<<<<<< ours
 * Buscar serviços de uma empresa
>>>>>>> theirs
 */
export async function getServices(
  profileId: string,
): Promise<BusinessCatalogItem[]> {
  try {
    return await businessCatalogService.listServices(profileId);
  } catch (error) {
    logger.error("Error fetching business services:", error);
    throw error;
=======
 * Buscar serviços ativos de uma empresa (leitura pública).
 *
 * Erro propaga (erro ≠ vazio), `is_active` filtra no servidor — inativos
 * não ocupam o teto de linhas do PostgREST — e a leitura é exaustiva em
 * faixas, com ordem total (`name`, `id`) para as faixas não duplicarem
 * nem pularem itens. O catálogo do gestor (com inativos) é
 * `businessCatalogService.list`, não esta leitura.
 */
export async function getServices(
  businessId: string,
): Promise<BusinessServiceRow[]> {
  if (!isValidBusinessId(businessId)) {
    throw new Error("ID de empresa inválido");
  }

  const PAGE_SIZE = 500;
  const services: BusinessServiceRow[] = [];
  try {
    for (let from = 0; ; from += PAGE_SIZE) {
      const { data, error } = await businessQueriesDb
        .from<BusinessServiceRow>("business_services")
        .select("*")
        .eq("business_id", businessId)
        .eq("is_active", true)
        .order("name", { ascending: true })
        .order("id", { ascending: true })
        .range(from, from + PAGE_SIZE - 1);

      if (error) throw error;
      const page = data || [];
      services.push(...page);
      if (page.length < PAGE_SIZE) break;
    }
    return services;
  } catch (error) {
    const message = extractErrorMessage(error);
    throw new Error(`Erro ao buscar serviços: ${message}`);
>>>>>>> theirs
  }
}

/**
 * Onda 282 — empresas relacionadas paginadas além do teto.
 *
 * Antes: limit cru sem ordem estável, erro devolvido como [] e o
 * detalhe cortava em slice(0, 4)/slice(0, 3) sem total nem carregar
 * mais. Agora: ordem estável por profile_id (cursor keyset), count
 * exact da primeira página como total honesto e erro LANÇA
 * (erro ≠ vazio). Busca pageSize+1; a linha extra só prova hasMore.
 */
export type SimilarBusinessesPage = RelatedPage<Partial<Business>, string>;

const SIMILAR_BUSINESSES_MAX_PAGE_SIZE = 100;
const SIMILAR_CURSOR_PATTERN = /^[A-Za-z0-9_-]+$/;

export async function getSimilarBusinessesPage(
  profileId: string,
  category: string,
  options: { limit?: number; cursor?: string | null } = {},
): Promise<SimilarBusinessesPage> {
  const pageSize = normalizeRelatedPageSize(
    options.limit,
    5,
    SIMILAR_BUSINESSES_MAX_PAGE_SIZE,
  );
  const cursor = options.cursor ?? null;
  if (cursor !== null && !SIMILAR_CURSOR_PATTERN.test(cursor)) {
    throw new Error("Cursor de empresas relacionadas inválido");
  }

  let query = supabase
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
<<<<<<< ours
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
=======
      { count: "exact" },
    )
    .eq("category", category)
    .eq("status", "active")
    .neq("profile_id", profileId);

  if (cursor) {
    query = query.gt("profile_id", cursor);
  }
>>>>>>> theirs

  const { data, error, count } = await query
    .order("profile_id", { ascending: true })
    .limit(pageSize + 1);

<<<<<<< ours
      return {
        id: typed.profile_id,
        name: typed.business_name,
        slug: typed.slug,
        category: typed.category,
        is_premium: typed.is_premium || false,
        is_verified: typed.is_verified,
      } as Partial<Business>;
    });
  } catch (error) {
    logger.error("Error in getSimilarBusinesses:", error);
=======
  if (error) {
    logger.error("Error fetching similar businesses:", error);
>>>>>>> theirs
    throw error;
  }

  const mapped = ((data as unknown[]) || []).map((item: unknown) => {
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
      is_premium: typed.is_premium || false,
      is_verified: typed.is_verified,
    } as Partial<Business>;
  });

  return buildRelatedPage(mapped, pageSize, count, (item) => item.id ?? "");
}

/**
 * Buscar empresas similares (mesma categoria) — primeira página.
 * Erro de leitura propaga (antes devolvia [], erro = vazio).
 */
export async function getSimilarBusinesses(
  profileId: string,
  category: string,
  limit = 5,
): Promise<Partial<Business>[]> {
  const page = await getSimilarBusinessesPage(profileId, category, { limit });
  return page.items;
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
