import { supabase } from "@/integrations/supabase";
import { parseFareMoney } from "@/core/mobility/services/fareMoney";
import { logger } from "@/shared/utils/logger";
import { buildSafeOrILikeFilter } from "@/shared/utils/sqlSanitization";

type ErrorLike = { message?: string | null; code?: string | null } | null;

type QueryPayload<TRow> = {
  data: TRow[] | null;
  error: ErrorLike;
  count?: number | null;
};

type SingleQueryPayload<TRow> = {
  data: TRow | null;
  error: ErrorLike;
  count?: number | null;
};

type RpcPayload<TRow> = {
  data: TRow | null;
  error: ErrorLike;
};

type TableClient<TRow> = PromiseLike<QueryPayload<TRow>> & {
  select(columns?: string, options?: { count?: "exact"; head?: boolean }): TableClient<TRow>;
  insert(values: Record<string, unknown> | readonly Record<string, unknown>[]): TableClient<TRow>;
  update(values: Record<string, unknown>): TableClient<TRow>;
  delete(): TableClient<TRow>;
  eq(column: string, value: unknown): TableClient<TRow>;
  or(filters: string): TableClient<TRow>;
  lt(column: string, value: unknown): TableClient<TRow>;
  gt(column: string, value: unknown): TableClient<TRow>;
  gte(column: string, value: unknown): TableClient<TRow>;
  lte(column: string, value: unknown): TableClient<TRow>;
  not(column: string, operator: string, value: unknown): TableClient<TRow>;
  order(column: string, options?: { ascending: boolean }): TableClient<TRow>;
  range(from: number, to: number): TableClient<TRow>;
  limit(value: number): TableClient<TRow>;
  single(): Promise<SingleQueryPayload<TRow>>;
};

type AdminPromotionsDbClient = {
  from<TRow = Record<string, unknown>>(table: string): TableClient<TRow>;
  rpc<TRow = unknown>(fn: string, args?: Record<string, unknown>): Promise<RpcPayload<TRow>>;
};

const db = supabase as unknown as AdminPromotionsDbClient;

type PromotionType = "percentage" | "fixed" | "freebie";

type PromotionRow = {
  id: string;
  business_id: string | null;
  code: string;
  title: string;
  description: string | null;
  type: PromotionType;
  discount_value: number | null;
  min_purchase: number | null;
  max_discount: number | null;
  usage_limit: number | null;
  usage_count: number | null;
  starts_at: string;
  expires_at: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  business?: PromotionBusinessRow | readonly PromotionBusinessRow[] | null;
};

type PromotionBusinessRow = {
  id: string;
  business_name: string | null;
  slug: string | null;
};

type PromotionInsertRow = Partial<PromotionRow>;
type PromotionUpdateRow = Partial<PromotionRow>;

export interface PromotionStats {
  total: number;
  active: number;
  expired: number;
  scheduled: number;
  byType: Record<string, number>;
  totalDiscountValue: number;
  totalUsage: number;
  invalidMoneyRows: number;
}

export interface Promotion {
  id: string;
  business_id?: string;
  code: string;
  title: string;
  description?: string;
  type: PromotionType;
  discount_value?: number;
  min_purchase?: number;
  max_discount?: number;
  usage_limit?: number;
  usage_count: number;
  starts_at: string;
  expires_at?: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  business?: {
    id: string;
    name?: string;
    logo_url?: string | null;
    slug?: string | null;
  } | null;
}

function normalizeBusiness(
  business: PromotionRow["business"],
): Promotion["business"] {
  const resolved = Array.isArray(business) ? business[0] : business;
  if (!resolved) return null;

  return {
    id: resolved.id,
    name: resolved.business_name ?? undefined,
    logo_url: null,
    slug: resolved.slug ?? undefined,
  };
}

// Dinheiro de promocao fail-closed (SSOT parseFareMoney, pagamentos
// onda 22): negativo, NaN, texto nao numerico ou >2 casas do banco
// viram ausencia (undefined), nunca valor cru exibido/somado. Para
// promocao percentual, desconto acima de 100% tambem e invalido —
// passaria de 100% de desconto e preco negativo na ponta. Ausencia
// real (null no banco) segue ausencia, sem contar como invalido.
function sanitizePromotionMoney(
  value: number | string | null | undefined,
  type?: PromotionType | null,
): number | undefined {
  const parsed = parseFareMoney(value);
  if (parsed === null) return undefined;
  if (type === "percentage" && parsed > 100) return undefined;
  return parsed;
}

function isInvalidPromotionMoney(
  value: number | string | null | undefined,
  type?: PromotionType | null,
): boolean {
  return value !== null && value !== undefined && sanitizePromotionMoney(value, type) === undefined;
}

function hasInvalidPromotionMoney(row: {
  discount_value?: number | string | null;
  min_purchase?: number | string | null;
  max_discount?: number | string | null;
  type?: PromotionType | null;
}): boolean {
  return (
    isInvalidPromotionMoney(row.discount_value, row.type) ||
    isInvalidPromotionMoney(row.min_purchase) ||
    isInvalidPromotionMoney(row.max_discount)
  );
}

function sanitizeUsageCount(value: number | null | undefined): number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : 0;
}

function isValidCountInput(value: number | null | undefined): boolean {
  return value === null || value === undefined || (Number.isInteger(value) && value >= 0);
}

// Escrita fail-closed: valor de dinheiro invalido no input recusa a
// gravacao inteira (create devolve null, update devolve false) em vez
// de gravar cru ou descartar o campo em silencio.
function hasInvalidPromotionWriteInput(data: Partial<Promotion>): boolean {
  if (
    hasInvalidPromotionMoney({
      discount_value: data.discount_value,
      min_purchase: data.min_purchase,
      max_discount: data.max_discount,
      type: data.type,
    })
  ) {
    return true;
  }
  return !isValidCountInput(data.usage_limit) || !isValidCountInput(data.usage_count);
}

function mapPromotion(row: PromotionRow): Promotion {
  return {
    id: row.id,
    business_id: row.business_id ?? undefined,
    code: row.code,
    title: row.title,
    description: row.description ?? undefined,
    type: row.type,
    discount_value: sanitizePromotionMoney(row.discount_value, row.type),
    min_purchase: sanitizePromotionMoney(row.min_purchase),
    max_discount: sanitizePromotionMoney(row.max_discount),
    usage_limit: row.usage_limit ?? undefined,
    usage_count: sanitizeUsageCount(row.usage_count),
    starts_at: row.starts_at,
    expires_at: row.expires_at ?? undefined,
    is_active: row.is_active,
    created_at: row.created_at,
    updated_at: row.updated_at,
    business: normalizeBusiness(row.business),
  };
}

function toPromotionWrite(data: Partial<Promotion>): PromotionInsertRow {
  const payload: PromotionInsertRow = {};
  if (data.business_id !== undefined) payload.business_id = data.business_id;
  if (data.code !== undefined) payload.code = data.code.toUpperCase();
  if (data.title !== undefined) payload.title = data.title;
  if (data.description !== undefined) payload.description = data.description ?? null;
  if (data.type !== undefined) payload.type = data.type;
  if (data.discount_value !== undefined) payload.discount_value = data.discount_value;
  if (data.min_purchase !== undefined) payload.min_purchase = data.min_purchase;
  if (data.max_discount !== undefined) payload.max_discount = data.max_discount;
  if (data.usage_limit !== undefined) payload.usage_limit = data.usage_limit;
  if (data.usage_count !== undefined) payload.usage_count = data.usage_count;
  if (data.starts_at !== undefined) payload.starts_at = data.starts_at;
  if (data.expires_at !== undefined) payload.expires_at = data.expires_at ?? null;
  if (data.is_active !== undefined) payload.is_active = data.is_active;
  if (data.created_at !== undefined) payload.created_at = data.created_at;
  if (data.updated_at !== undefined) payload.updated_at = data.updated_at;
  return payload;
}

class AdminPromotionsServiceClass {
  async getStats(): Promise<PromotionStats> {
    try {
      const { data, error } = await db
        .from<PromotionRow>("promotions")
        .select("*");

      if (error) throw error;

      const promotions = data ?? [];
      const now = new Date();
      const stats: PromotionStats = {
        total: promotions.length,
        // SSOT com o badge da pagina: inativa > agendada > expirada > ativa.
        // Agendada (starts_at futuro) nao conta como ativa.
        active: promotions.filter(
          (promotion) =>
            promotion.is_active &&
            new Date(promotion.starts_at) <= now &&
            (!promotion.expires_at || new Date(promotion.expires_at) > now),
        ).length,
        expired: promotions.filter(
          (promotion) => Boolean(promotion.expires_at && new Date(promotion.expires_at) < now),
        ).length,
        scheduled: promotions.filter(
          (promotion) => promotion.is_active && new Date(promotion.starts_at) > now,
        ).length,
        byType: {},
        totalDiscountValue: 0,
        totalUsage: promotions.reduce(
          (sum, promotion) => sum + sanitizeUsageCount(promotion.usage_count),
          0,
        ),
        invalidMoneyRows: 0,
      };

      for (const promotion of promotions) {
        stats.byType[promotion.type] = (stats.byType[promotion.type] ?? 0) + 1;
        if (hasInvalidPromotionMoney(promotion)) {
          stats.invalidMoneyRows += 1;
        }
        // So promocao fixa tem valor em R$ por uso. Percentual somado
        // como reais (10% x 5 usos = "R$ 50") e metrica inventada;
        // brinde idem. Sem registro de resgate, nao ha valor real.
        const discountValue =
          promotion.type === "fixed"
            ? sanitizePromotionMoney(promotion.discount_value, promotion.type)
            : undefined;
        if (discountValue) {
          stats.totalDiscountValue += discountValue * sanitizeUsageCount(promotion.usage_count);
        }
      }

      return stats;
    } catch (error) {
      logger.error("AdminPromotionsService.getStats", error as Error);
      throw error;
    }
  }

  async getAllPromotions(params: {
    page?: number;
    limit?: number;
    search?: string;
    type?: string;
    status?: "active" | "expired" | "scheduled" | "all";
    businessId?: string;
  } = {}) {
    try {
      const {
        page = 1,
        limit = 20,
        search,
        type,
        status = "all",
        businessId,
      } = params;

      let query = db.from<PromotionRow>("promotions").select(
        `
          *,
          business:business_data(
            id,
            business_name,
            slug
          )
        `,
        { count: "exact" },
      );

      if (search) {
        const searchFilter = buildSafeOrILikeFilter(["code", "title"], search);
        if (searchFilter) {
          query = query.or(searchFilter);
        }
      }

      if (type) {
        query = query.eq("type", type);
      }

      if (businessId) {
        query = query.eq("business_id", businessId);
      }

      const now = new Date().toISOString();
      if (status === "active") {
        query = query
          .eq("is_active", true)
          .lte("starts_at", now)
          .or(`expires_at.is.null,expires_at.gt.${now}`);
      } else if (status === "expired") {
        query = query.lt("expires_at", now);
      } else if (status === "scheduled") {
        query = query.eq("is_active", true).gt("starts_at", now);
      }

      const from = (page - 1) * limit;
      const to = from + limit - 1;
      const { data, error, count } = await query
        .range(from, to)
        .order("created_at", { ascending: false });

      if (error) throw error;

      return {
        data: (data ?? []).map(mapPromotion),
        count: count ?? 0,
        page,
        limit,
        totalPages: Math.ceil((count ?? 0) / limit),
      };
    } catch (error) {
      logger.error("AdminPromotionsService.getAllPromotions", error as Error, params);
      throw error;
    }
  }

  async createPromotion(data: Partial<Promotion>): Promise<Promotion | null> {
    try {
      if (hasInvalidPromotionWriteInput(data)) {
        logger.error(
          "AdminPromotionsService.createPromotion",
          new Error("Valor de dinheiro ou contagem invalido na promocao."),
          data,
        );
        return null;
      }
      const payload = toPromotionWrite(data);
      const { data: promotion, error } = await db
        .from<PromotionRow>("promotions")
        .insert(payload)
        .select("*")
        .single();

      if (error) throw error;
      return promotion ? mapPromotion(promotion) : null;
    } catch (error) {
      logger.error("AdminPromotionsService.createPromotion", error as Error, data);
      return null;
    }
  }

  async updatePromotion(id: string, data: Partial<Promotion>): Promise<boolean> {
    try {
      if (hasInvalidPromotionWriteInput(data)) {
        logger.error(
          "AdminPromotionsService.updatePromotion",
          new Error("Valor de dinheiro ou contagem invalido na promocao."),
          { id, data },
        );
        return false;
      }
      const payload = toPromotionWrite(data);
      if (Object.keys(payload).length === 0) return true;

      const { data: rows, error } = await db
        .from<PromotionRow>("promotions")
        .update(payload as PromotionUpdateRow)
        .eq("id", id)
        .select("id");

      if (error) throw error;
      // 0 linhas com error=null (id inexistente/RLS) nao e sucesso.
      return Array.isArray(rows) && rows.length > 0;
    } catch (error) {
      logger.error("AdminPromotionsService.updatePromotion", error as Error, { id, data });
      return false;
    }
  }

  async toggleActive(promotionId: string, isActive: boolean): Promise<boolean> {
    try {
      const { data, error } = await db
        .from<PromotionRow>("promotions")
        .update({ is_active: isActive })
        .eq("id", promotionId)
        .select("id");

      if (error) throw error;
      return Array.isArray(data) && data.length > 0;
    } catch (error) {
      logger.error("AdminPromotionsService.toggleActive", error as Error, {
        promotionId,
        isActive,
      });
      return false;
    }
  }

  async deletePromotion(promotionId: string): Promise<boolean> {
    try {
      const { data, error } = await db
        .from<PromotionRow>("promotions")
        .delete()
        .eq("id", promotionId)
        .select("id");

      if (error) throw error;
      return Array.isArray(data) && data.length > 0;
    } catch (error) {
      logger.error("AdminPromotionsService.deletePromotion", error as Error, {
        promotionId,
      });
      return false;
    }
  }

  async getExpiringPromotions(daysAhead = 7): Promise<Promotion[]> {
    try {
      const now = new Date();
      const futureDate = new Date();
      futureDate.setDate(futureDate.getDate() + daysAhead);

      const { data, error } = await db.from<PromotionRow>("promotions").select(
        `
          *,
          business:business_data(
            id,
            business_name,
            slug
          )
        `,
      )
        .eq("is_active", true)
        .not("expires_at", "is", null)
        .gte("expires_at", now.toISOString())
        .lte("expires_at", futureDate.toISOString())
        .order("expires_at", { ascending: true });

      if (error) throw error;
      return (data ?? []).map(mapPromotion);
    } catch (error) {
      logger.error("AdminPromotionsService.getExpiringPromotions", error as Error, {
        daysAhead,
      });
      throw error;
    }
  }

  async getTopPromotions(limit = 10): Promise<Promotion[]> {
    try {
      const { data, error } = await db.from<PromotionRow>("promotions").select(
        `
          *,
          business:business_data(
            id,
            business_name,
            slug
          )
        `,
      )
        .order("usage_count", { ascending: false })
        .limit(limit);

      if (error) throw error;
      return (data ?? []).map(mapPromotion);
    } catch (error) {
      logger.error("AdminPromotionsService.getTopPromotions", error as Error, { limit });
      throw error;
    }
  }

  async validateCode(
    code: string,
  ): Promise<{ valid: boolean; promotion?: Promotion; reason?: string }> {
    try {
      const { data: promotion, error } = await db
        .from<PromotionRow>("promotions")
        .select("*")
        .eq("code", code.toUpperCase())
        .single();

      if (error || !promotion) {
        return { valid: false, reason: "Codigo nao encontrado" };
      }

      if (!promotion.is_active) {
        return { valid: false, reason: "Promocao inativa" };
      }

      if (hasInvalidPromotionMoney(promotion)) {
        return { valid: false, reason: "Promocao com valor invalido" };
      }

      const now = new Date();
      if (new Date(promotion.starts_at) > now) {
        return { valid: false, reason: "Promocao ainda nao iniciou" };
      }

      if (promotion.expires_at && new Date(promotion.expires_at) < now) {
        return { valid: false, reason: "Promocao expirada" };
      }

      if (promotion.usage_limit && sanitizeUsageCount(promotion.usage_count) >= promotion.usage_limit) {
        return { valid: false, reason: "Limite de uso atingido" };
      }

      return { valid: true, promotion: mapPromotion(promotion) };
    } catch (error) {
      logger.error("AdminPromotionsService.validateCode", error as Error, { code });
      return { valid: false, reason: "Erro ao validar codigo" };
    }
  }

  async incrementUsage(promotionId: string): Promise<boolean> {
    try {
      const { error } = await db.rpc("increment_promotion_usage", {
        promotion_id: promotionId,
      });

      if (error) throw error;
      return true;
    } catch (error) {
      logger.error("AdminPromotionsService.incrementUsage", error as Error, {
        promotionId,
      });
      return false;
    }
  }
}

export const adminPromotionsService = new AdminPromotionsServiceClass();
