/**
 * AdminClassifiedsService - Servico de administracao de classificados
 *
 * SSOT COMPLIANCE: Delega para ClassifiedService (modules/classifieds)
 * Este servico encapsula operacoes administrativas de classificados,
 * delegando para o ClassifiedService (SSOT) sempre que possivel.
 */

import { supabase } from "@/integrations/supabase";
import { logger } from "@/shared/utils/logger";
import { REPORT_STATUS } from "@/shared/types/constants";
import { CLASSIFIED_STATUS } from "@/core/classifieds/constants/statuses";
import { toClassifiedUpdate } from "@/core/classifieds/services/classifieds.write-model";
import type { UpdateClassifiedInput } from "@/core/classifieds/services/types";
import { profileService } from "@/core/profiles/services/ProfileService";
import { buildSafeOrILikeFilter } from "@/shared/utils/sqlSanitization";

export interface AdminClassifiedData {
  [key: string]: unknown;
  id?: string;
  title?: string;
  description?: string;
  price?: number;
  category?: string;
  category_id?: string | null;
  subcategory_id?: string | null;
  location_id?: string | null;
  seller_id?: string;
  status?: string;
  created_at?: string;
  updated_at?: string;
  seller_name?: string;
  seller_avatar?: string;
  seller_phone?: string;
  seller_whatsapp?: string;
}

export interface ClassifiedsStats {
  total: number;
  active: number;
  inactive: number;
  sold: number;
  pending: number;
  rejected: number;
}

export interface ClassifiedsListResult {
  data: AdminClassifiedData[];
  total: number;
  page: number;
  totalPages: number;
}

export interface ClassifiedCategoryCoverageItem {
  id: string;
  name: string;
  slug: string;
  isActive: boolean;
  subcategories: number;
  activeSubcategories: number;
  classifieds: number;
  activeClassifieds: number;
  pendingClassifieds: number;
}

export interface ClassifiedCategoryCoverageResult {
  totalCategories: number;
  activeCategories: number;
  totalSubcategories: number;
  activeSubcategories: number;
  unclassifiedAds: number;
  categories: ClassifiedCategoryCoverageItem[];
}

export interface ClassifiedSellerCoverageItem {
  sellerId: string;
  sellerName: string;
  phone: string | null;
  whatsapp: string | null;
  totalAds: number;
  activeAds: number;
  pendingAds: number;
  soldAds: number;
  rejectedAds: number;
  inactiveAds: number;
  lastAdAt: string | null;
}

export interface ClassifiedSellerCoverageResult {
  totalSellers: number;
  sellersWithActiveAds: number;
  sellersWithPendingAds: number;
  sellers: ClassifiedSellerCoverageItem[];
}

export interface ClassifiedPolicySummary {
  totalClassifieds: number;
  missingCategoryId: number;
  missingSubcategoryId: number;
  missingLocationId: number;
  missingPublicId: number;
  missingSlug: number;
  withUnmappedCategoryOnly: number;
}

interface ClassifiedStatusRow {
  status: string | null;
}

interface SellerProfileRow {
  id: string;
  name?: string | null;
  phone?: string | null;
  whatsapp?: string | null;
}

interface ClassifiedListRow extends AdminClassifiedData {
  seller?: {
    name?: string | null;
    avatar_url?: string | null;
  } | null;
  classified_categories?: { slug?: string | null } | null;
  classified_subcategories?: { slug?: string | null } | null;
}

/**
 * Leitura exaustiva paginada (resíduo onda 280): select sem range é
 * truncado em silêncio pelo teto do PostgREST (1000 linhas), então
 * totais/agregações da fila de anúncios admin mentiam acima do teto.
 * Pagina com range até esgotar — mesmo padrão de
 * getClassifiedsCreatedAtInPeriod. Erro em qualquer página lança:
 * total parcial nunca é apresentado como total.
 */
const ADMIN_CLASSIFIEDS_PAGE_SIZE = 1000;

async function fetchAllRows<T>(
  buildPage: (
    from: number,
    to: number,
  ) => PromiseLike<{ data: T[] | null; error: unknown }>,
): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += ADMIN_CLASSIFIEDS_PAGE_SIZE) {
    const { data, error } = await buildPage(
      from,
      from + ADMIN_CLASSIFIEDS_PAGE_SIZE - 1,
    );
    if (error) throw error;
    const page = data ?? [];
    rows.push(...page);
    if (page.length < ADMIN_CLASSIFIEDS_PAGE_SIZE) break;
  }
  return rows;
}

/**
 * Ack exato de mutacao de moderacao: exatamente a linha comandada, com o
 * status comandado. Array nao-vazio qualquer (outro id, varias linhas ou
 * status oposto) nao prova que o anuncio comandado mudou — sem isso o
 * painel afirmava "aprovado/rejeitado/excluido" sem prova do alvo.
 */
function assertClassifiedMutationAck(
  data: unknown,
  id: string,
  status: string | null,
  message: string,
): void {
  const rows = Array.isArray(data) ? data : [];
  const row =
    rows.length === 1 && rows[0] && typeof rows[0] === "object"
      ? (rows[0] as { id?: unknown; status?: unknown })
      : null;
  if (!row || row.id !== id || (status !== null && row.status !== status)) {
    throw new Error(message);
  }
}

class AdminClassifiedsServiceClass {
  async getTotalClassifiedsCount(): Promise<number> {
    const { count, error } = await supabase
      .from("classifieds")
      .select("*", { count: "exact", head: true });

    if (error) {
      logger.error("Error fetching total classifieds count:", error);
      throw error;
    }

    if (count === null || count === undefined) {
      throw new Error("Contagem de classificados indisponivel.");
    }
    return count;
  }

  async getClassifiedsCreatedInPeriod(startDate: Date, endDate: Date): Promise<number> {
    const { count, error } = await supabase
      .from("classifieds")
      .select("*", { count: "exact", head: true })
      .gte("created_at", startDate.toISOString())
      .lt("created_at", endDate.toISOString());

    if (error) {
      logger.error("Error fetching classifieds created in period:", error);
      throw error;
    }

    if (count === null || count === undefined) {
      throw new Error("Contagem de classificados indisponivel.");
    }
    return count;
  }

  /**
   * Timestamps de classificados criados no período.
   * Fonte do gráfico de atividade do dashboard admin (onda 6b):
   * devolve os created_at da janela [startDate, endDate),
   * paginando até esgotar — sem o teto silencioso do
   * getRecentClassifieds(10).
   */
  async getClassifiedsCreatedAtInPeriod(startDate: Date, endDate: Date): Promise<string[]> {
    const pageSize = 1000;
    const createdAt: string[] = [];

    for (let from = 0; ; from += pageSize) {
      const { data, error } = await supabase
        .from("classifieds")
        .select("created_at")
        .gte("created_at", startDate.toISOString())
        .lt("created_at", endDate.toISOString())
        .order("created_at", { ascending: true })
        .order("id", { ascending: true })
        .range(from, from + pageSize - 1);

      if (error) {
        logger.error("Error fetching classified timestamps in period:", error);
        throw error;
      }

      const page = (data as Array<{ created_at: string }> | null) ?? [];
      page.forEach((row) => createdAt.push(row.created_at));
      if (page.length < pageSize) break;
    }

    return createdAt;
  }

  async getRecentClassifieds(limit = 10): Promise<AdminClassifiedData[]> {
    const { data, error } = await supabase
      .from("classifieds")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(limit);

    if (error) {
      logger.error("Error fetching recent classifieds:", error);
      throw error;
    }

    return (data || []) as AdminClassifiedData[];
  }

  async getPendingReportsCount(): Promise<number> {
    const { count, error } = await supabase
      .from("classified_reports")
      .select("*", { count: "exact", head: true })
      .eq("status", REPORT_STATUS.PENDING);

    if (error) {
      logger.error("Error fetching pending classified reports count:", error);
      throw error;
    }

    if (count === null || count === undefined) {
      throw new Error("Contagem de classificados indisponivel.");
    }
    return count;
  }

  /**
   * Busca estatisticas de classificados
   */
  async getStats(): Promise<ClassifiedsStats> {
    try {
      const rows = await fetchAllRows<ClassifiedStatusRow>((from, to) =>
        supabase
          .from("classifieds")
          .select("status")
          .not("status", "is", null)
          .order("id", { ascending: true })
          .range(from, to),
      );
      const stats: ClassifiedsStats = {
        total: rows.length,
        active: rows.filter((c) => c.status === CLASSIFIED_STATUS.ACTIVE).length,
        inactive: rows.filter((c) => c.status === CLASSIFIED_STATUS.INACTIVE).length,
        sold: rows.filter((c) => c.status === CLASSIFIED_STATUS.SOLD).length,
        pending: rows.filter((c) => c.status === CLASSIFIED_STATUS.PENDING).length,
        rejected: rows.filter((c) => c.status === CLASSIFIED_STATUS.REJECTED).length,
      };

      return stats;
    } catch (error) {
      logger.error("Error in getStats:", error);
      throw error;
    }
  }

  async getCategoryCoverage(): Promise<ClassifiedCategoryCoverageResult> {
    try {
      const [categories, subcategories, classifieds] = await Promise.all([
        fetchAllRows<{ id: string; name: string; slug: string; is_active: boolean }>(
          (from, to) =>
            supabase
              .from("classified_categories")
              .select("id, name, slug, is_active")
              .order("name", { ascending: true })
              .order("id", { ascending: true })
              .range(from, to),
        ),
        fetchAllRows<{ id: string; category_id: string; is_active: boolean }>(
          (from, to) =>
            supabase
              .from("classified_subcategories")
              .select("id, category_id, is_active")
              .order("id", { ascending: true })
              .range(from, to),
        ),
        fetchAllRows<{ id: string; category_id: string | null; status: string | null }>(
          (from, to) =>
            supabase
              .from("classifieds")
              .select("id, category_id, status")
              .order("id", { ascending: true })
              .range(from, to),
        ),
      ]);

      const subcategoryByCategory = new Map<string, { total: number; active: number }>();
      for (const subcategory of subcategories) {
        const previous = subcategoryByCategory.get(subcategory.category_id) ?? { total: 0, active: 0 };
        subcategoryByCategory.set(subcategory.category_id, {
          total: previous.total + 1,
          active: previous.active + (subcategory.is_active ? 1 : 0),
        });
      }

      const classifiedsByCategory = new Map<string, { total: number; active: number; pending: number }>();
      let unclassifiedAds = 0;
      for (const classified of classifieds) {
        if (!classified.category_id) {
          unclassifiedAds += 1;
          continue;
        }

        const previous = classifiedsByCategory.get(classified.category_id) ?? { total: 0, active: 0, pending: 0 };
        classifiedsByCategory.set(classified.category_id, {
          total: previous.total + 1,
          active: previous.active + (classified.status === CLASSIFIED_STATUS.ACTIVE ? 1 : 0),
          pending: previous.pending + (classified.status === CLASSIFIED_STATUS.PENDING ? 1 : 0),
        });
      }

      const categoryCoverage = categories.map((category) => {
        const subcat = subcategoryByCategory.get(category.id) ?? { total: 0, active: 0 };
        const ads = classifiedsByCategory.get(category.id) ?? { total: 0, active: 0, pending: 0 };
        return {
          id: category.id,
          name: category.name,
          slug: category.slug,
          isActive: category.is_active,
          subcategories: subcat.total,
          activeSubcategories: subcat.active,
          classifieds: ads.total,
          activeClassifieds: ads.active,
          pendingClassifieds: ads.pending,
        } satisfies ClassifiedCategoryCoverageItem;
      });

      return {
        totalCategories: categories.length,
        activeCategories: categories.filter((category) => category.is_active).length,
        totalSubcategories: subcategories?.length || 0,
        activeSubcategories: subcategories?.filter((subcategory) => subcategory.is_active).length || 0,
        unclassifiedAds,
        categories: categoryCoverage,
      };
    } catch (error) {
      logger.error("Error in getCategoryCoverage:", error);
      throw error;
    }
  }

  async getSellerCoverage(options?: { limit?: number }): Promise<ClassifiedSellerCoverageResult> {
    try {
      const limit = Math.max(1, Math.min(options?.limit ?? 30, 100));
      const classifiedRows = await fetchAllRows<{
        seller_id: string;
        status: string | null;
        created_at: string;
      }>((from, to) =>
        supabase
          .from("classifieds")
          .select("seller_id, status, created_at")
          .order("created_at", { ascending: false })
          .order("id", { ascending: true })
          .range(from, to),
      );

      const sellerMap = new Map<string, Omit<ClassifiedSellerCoverageItem, "sellerName" | "phone" | "whatsapp">>();

      for (const row of classifiedRows) {
        const previous = sellerMap.get(row.seller_id) ?? {
          sellerId: row.seller_id,
          totalAds: 0,
          activeAds: 0,
          pendingAds: 0,
          soldAds: 0,
          rejectedAds: 0,
          inactiveAds: 0,
          lastAdAt: null,
        };

        sellerMap.set(row.seller_id, {
          ...previous,
          totalAds: previous.totalAds + 1,
          activeAds: previous.activeAds + (row.status === CLASSIFIED_STATUS.ACTIVE ? 1 : 0),
          pendingAds: previous.pendingAds + (row.status === CLASSIFIED_STATUS.PENDING ? 1 : 0),
          soldAds: previous.soldAds + (row.status === CLASSIFIED_STATUS.SOLD ? 1 : 0),
          rejectedAds: previous.rejectedAds + (row.status === CLASSIFIED_STATUS.REJECTED ? 1 : 0),
          inactiveAds: previous.inactiveAds + (row.status === CLASSIFIED_STATUS.INACTIVE ? 1 : 0),
          lastAdAt: previous.lastAdAt && previous.lastAdAt > row.created_at ? previous.lastAdAt : row.created_at,
        });
      }

      const rankedSellers = Array.from(sellerMap.values())
        .sort((a, b) => b.totalAds - a.totalAds || (b.lastAdAt || "").localeCompare(a.lastAdAt || ""))
        .slice(0, limit);
      const sellerIds = rankedSellers.map((seller) => seller.sellerId);
      let profileMap = new Map<string, { name: string | null; phone: string | null; whatsapp: string | null }>();

      if (sellerIds.length > 0) {
        const profileRows = await profileService.getAccessibleProfilesByIds(sellerIds);
        const rows: SellerProfileRow[] = profileRows || [];
        profileMap = new Map(
          rows.map((profile) => [
            profile.id,
            {
              name: profile.name ?? null,
              phone: profile.phone ?? null,
              whatsapp: profile.whatsapp ?? null,
            },
          ]),
        );
      }

      const sellers = rankedSellers.map((seller) => {
          const profile = profileMap.get(seller.sellerId);
          return {
            ...seller,
            sellerName: profile?.name || "Sem nome",
            phone: profile?.phone ?? null,
            whatsapp: profile?.whatsapp ?? null,
          } satisfies ClassifiedSellerCoverageItem;
        });

      return {
        totalSellers: sellerMap.size,
        sellersWithActiveAds: Array.from(sellerMap.values()).filter((seller) => seller.activeAds > 0).length,
        sellersWithPendingAds: Array.from(sellerMap.values()).filter((seller) => seller.pendingAds > 0).length,
        sellers,
      };
    } catch (error) {
      logger.error("Error in getSellerCoverage:", error);
      throw error;
    }
  }

  async getPolicySummary(): Promise<ClassifiedPolicySummary> {
    try {
      const rows = await fetchAllRows<{
        id: string;
        category: string | null;
        category_id: string | null;
        subcategory_id: string | null;
        location_id: string | null;
        public_id: string | null;
        slug: string | null;
      }>((from, to) =>
        supabase
          .from("classifieds")
          .select("id, category, category_id, subcategory_id, location_id, public_id, slug")
          .order("id", { ascending: true })
          .range(from, to),
      );
      return {
        totalClassifieds: rows.length,
        missingCategoryId: rows.filter((row) => !row.category_id).length,
        missingSubcategoryId: rows.filter((row) => !row.subcategory_id).length,
        missingLocationId: rows.filter((row) => !row.location_id).length,
        missingPublicId: rows.filter((row) => !row.public_id).length,
        missingSlug: rows.filter((row) => !row.slug).length,
        withUnmappedCategoryOnly: rows.filter((row) => Boolean(row.category) && !row.category_id).length,
      };
    } catch (error) {
      logger.error("Error in getPolicySummary:", error);
      throw error;
    }
  }

  /**
   * Busca todos os classificados com paginacao
   * SSOT: Delega para ClassifiedsService.queries.getAllClassifieds
   */
  async getAllClassifieds(options: {
    page?: number;
    limit?: number;
    search?: string;
    status?: string;
    categoryId?: string;
  }): Promise<ClassifiedsListResult> {
    try {
      const page = Math.max(1, Math.floor(options.page || 1));
      const limit = Math.max(1, Math.min(Math.floor(options.limit || 20), 100));
      const offset = (page - 1) * limit;

      const searchFilter = options.search?.trim()
        ? buildSafeOrILikeFilter(["title", "description"], options.search)
        : null;
      // Termo informado mas impesquisável (ex.: "%%%") falha fechado:
      // listar todos afirmaria um casamento que não houve.
      if (options.search?.trim() && !searchFilter) {
        return { data: [], total: 0, page, totalPages: 0 };
      }

      let query = supabase
        .from("classifieds")
        .select(
          `
          *,
          seller:profiles!seller_id (
            id,
            name,
            avatar_url
          ),
          locations(name, slug),
          classified_categories(slug, name),
          classified_subcategories(slug, name)
          `,
          { count: "exact" }
        );

      // Aplica filtro de status se fornecido
      if (options.status) {
        query = query.eq("status", options.status);
      }

      // Busca via SSOT (título+descrição, variante acento-insensível;
      // multi-termo herdado do SSOT na fusão).
      if (searchFilter) {
        query = query.or(searchFilter);
      }

      if (options.categoryId) {
        query = query.eq("category_id", options.categoryId);
      }

      query = query
        .order("created_at", { ascending: false })
        .order("id", { ascending: true })
        .range(offset, offset + limit - 1);

      const { data, error, count } = await query;

      if (error) {
        logger.error("Error fetching classifieds:", error);
        throw error;
      }
      // count exato ausente != total 0: sem o total real a paginação
      // truncaria a fila em silêncio. Falha honesta em vez de mentir.
      if (count === null || count === undefined) {
        throw new Error("Total de classificados indisponivel na listagem admin.");
      }

      const rows: ClassifiedListRow[] = data || [];
      const sellerIds = [...new Set(rows.map((item) => item.seller_id).filter(Boolean))] as string[];
      const accessibleProfiles = await profileService.getAccessibleProfilesByIds(sellerIds);
      const accessibleProfileMap = new Map(accessibleProfiles.map((profile) => [profile.id, profile]));
      const classifieds: AdminClassifiedData[] = rows.map((item) => ({
        ...item,
        seller_name: item.seller?.name,
        seller_avatar: item.seller?.avatar_url,
        seller_phone: item.seller_id
          ? accessibleProfileMap.get(item.seller_id)?.phone
          : undefined,
        seller_whatsapp: item.seller_id
          ? accessibleProfileMap.get(item.seller_id)?.whatsapp
          : undefined,
        category_slug: item.classified_categories?.slug,
        subcategory_slug: item.classified_subcategories?.slug,
      }));

      return {
        data: classifieds,
        total: count,
        page,
        totalPages: Math.ceil(count / limit),
      };
    } catch (error) {
      logger.error("Error in getAllClassifieds:", error);
      throw error;
    }
  }

  /**
   * Busca um classificado por ID
   * SSOT: Delega para ClassifiedsService.queries.getClassifiedById
   */
  async getClassifiedById(id: string): Promise<AdminClassifiedData | null> {
    try {
      const { data, error } = await supabase
        .from("classifieds")
        .select("*")
        .eq("id", id)
        .maybeSingle();

      if (error) {
        logger.error("Error fetching classified by id:", error);
        throw error;
      }

      if (!data) {
        return null;
      }

      assertClassifiedMutationAck(
        data ? [data] : data,
        id,
        null,
        "Leitura do classificado retornou outro anuncio que o comandado.",
      );
      return data as AdminClassifiedData;
    } catch (error) {
      logger.error("Error in getClassifiedById:", error);
      throw error;
    }
  }

  /**
   * Atualiza um classificado
   * SSOT: o payload de escrita nasce do write-model de classificados
   * (`toClassifiedUpdate`) — somente os campos do contrato sao
   * gravaveis por aqui. Status muda pelos metodos especificos
   * (approve/reject/toggleActive); campos fora do contrato
   * (seller_id, slug, id, created_at...) nunca sao escritos.
   */
  async updateClassified(
    id: string,
    updates: Partial<AdminClassifiedData>,
  ): Promise<AdminClassifiedData | null> {
    try {
      const existing = await this.getClassifiedById(id);

      if (!existing) {
        throw new Error("Classified not found");
      }

      // Monta o input somente com os campos do contrato do
      // write-model. `condition` e `photos` chegam como `unknown`
      // pelo indice aberto de AdminClassifiedData: fora da forma do
      // contrato (string / lista de strings), sao descartados em
      // vez de gravados crus. Ids anulaveis no tipo do admin so
      // sao repassados como string — o contrato do write-model nao
      // expressa limpeza de vinculo com null.
      const input: UpdateClassifiedInput = {};
      if (updates.title !== undefined) input.title = updates.title;
      if (updates.description !== undefined)
        input.description = updates.description;
      if (updates.price !== undefined) input.price = updates.price;
      if (updates.category !== undefined) input.category = updates.category;
      if (typeof updates.condition === "string")
        input.condition = updates.condition;
      if (Array.isArray(updates.photos))
        input.photos = updates.photos as string[];
      if (typeof updates.location_id === "string")
        input.location_id = updates.location_id;
      if (typeof updates.category_id === "string")
        input.category_id = updates.category_id;
      if (typeof updates.subcategory_id === "string")
        input.subcategory_id = updates.subcategory_id;

      const { data, error } = await supabase
        .from("classifieds")
        .update(toClassifiedUpdate(input))
        .eq("id", id)
        .select("*")
        .single();

      if (error) {
        logger.error("Error updating classified:", error);
        throw error;
      }

      assertClassifiedMutationAck(
        data ? [data] : data,
        id,
        null,
        "Classificado nao encontrado ou sem permissao para atualizar.",
      );
      return data as AdminClassifiedData;
    } catch (error) {
      logger.error("Error in updateClassified:", error);
      throw error;
    }
  }

  /**
   * Deleta um classificado
   * SSOT: Delega para ClassifiedsService.mutations.deleteClassified
   */
  async deleteClassified(id: string): Promise<boolean> {
    try {
      const existing = await this.getClassifiedById(id);
      
      if (!existing) {
        throw new Error("Classified not found");
      }

      // Sem .select(), RLS filtrando a linha devolve error=null e nada muda — sucesso falso.
      const { data, error } = await supabase
        .from("classifieds")
        .delete()
        .eq("id", id)
        .select("id");

      if (error) {
        logger.error("Error deleting classified:", error);
        throw error;
      }
      assertClassifiedMutationAck(
        data,
        id,
        null,
        "Classificado nao encontrado ou sem permissao para excluir.",
      );

      return true;
    } catch (error) {
      logger.error("Error in deleteClassified:", error);
      throw error;
    }
  }

  /**
   * Aprova um classificado (muda status para active)
   */
  async approveClassified(id: string): Promise<boolean> {
    try {
      // Sem .select(), RLS filtrando a linha devolve error=null e nada muda — sucesso falso.
      const { data, error } = await supabase
        .from("classifieds")
        .update({ status: CLASSIFIED_STATUS.ACTIVE })
        .eq("id", id)
        .select("id, status");

      if (error) {
        logger.error("Error approving classified:", error);
        throw error;
      }
      assertClassifiedMutationAck(
        data,
        id,
        CLASSIFIED_STATUS.ACTIVE,
        "Classificado nao encontrado ou sem permissao para aprovar.",
      );

      return true;
    } catch (error) {
      logger.error("Error in approveClassified:", error);
      throw error;
    }
  }

  /**
   * Rejeita um classificado (muda status para rejected)
   */
  async rejectClassified(id: string): Promise<boolean> {
    try {
      // Sem .select(), RLS filtrando a linha devolve error=null e nada muda — sucesso falso.
      const { data, error } = await supabase
        .from("classifieds")
        .update({ status: CLASSIFIED_STATUS.REJECTED })
        .eq("id", id)
        .select("id, status");

      if (error) {
        logger.error("Error rejecting classified:", error);
        throw error;
      }
      assertClassifiedMutationAck(
        data,
        id,
        CLASSIFIED_STATUS.REJECTED,
        "Classificado nao encontrado ou sem permissao para rejeitar.",
      );

      return true;
    } catch (error) {
      logger.error("Error in rejectClassified:", error);
      throw error;
    }
  }

  /**
   * Marca um classificado como vendido
   * SSOT: Delega para ClassifiedsService.mutations.markAsSold
   */
  async markAsSold(id: string): Promise<boolean> {
    try {
      const existing = await this.getClassifiedById(id);
      
      if (!existing) {
        throw new Error("Classified not found");
      }

      // Sem .select(), RLS filtrando a linha devolve error=null e nada muda — sucesso falso.
      const { data, error } = await supabase
        .from("classifieds")
        .update({ status: CLASSIFIED_STATUS.SOLD })
        .eq("id", id)
        .select("id, status");

      if (error) {
        logger.error("Error marking classified as sold:", error);
        throw error;
      }
      assertClassifiedMutationAck(
        data,
        id,
        CLASSIFIED_STATUS.SOLD,
        "Classificado nao encontrado ou sem permissao para marcar como vendido.",
      );

      return true;
    } catch (error) {
      logger.error("Error in markAsSold:", error);
      throw error;
    }
  }

  /**
   * Reativa um classificado
   * SSOT: Delega para ClassifiedsService.mutations.reactivateClassified
   */
  async reactivateClassified(id: string): Promise<boolean> {
    try {
      const existing = await this.getClassifiedById(id);
      
      if (!existing) {
        throw new Error("Classified not found");
      }

      // Sem .select(), RLS filtrando a linha devolve error=null e nada muda — sucesso falso.
      const { data, error } = await supabase
        .from("classifieds")
        .update({ status: CLASSIFIED_STATUS.ACTIVE })
        .eq("id", id)
        .select("id, status");

      if (error) {
        logger.error("Error reactivating classified:", error);
        throw error;
      }
      assertClassifiedMutationAck(
        data,
        id,
        CLASSIFIED_STATUS.ACTIVE,
        "Classificado nao encontrado ou sem permissao para reativar.",
      );

      return true;
    } catch (error) {
      logger.error("Error in reactivateClassified:", error);
      throw error;
    }
  }

  /**
   * Toggle active status (para quick actions)
   */
  async toggleActive(id: string, isActive: boolean): Promise<boolean> {
    try {
      const status = isActive ? CLASSIFIED_STATUS.ACTIVE : CLASSIFIED_STATUS.INACTIVE;
      // Sem .select(), RLS filtrando a linha devolve error=null e nada muda — sucesso falso.
      const { data, error } = await supabase
        .from("classifieds")
        .update({ status })
        .eq("id", id)
        .select("id, status");

      if (error) {
        logger.error("Error toggling classified active status:", error);
        throw error;
      }
      assertClassifiedMutationAck(
        data,
        id,
        status,
        "Classificado nao encontrado ou sem permissao para alterar.",
      );

      return true;
    } catch (error) {
      logger.error("Error in toggleActive:", error);
      throw error;
    }
  }
}

export const adminClassifiedsService = new AdminClassifiedsServiceClass();

