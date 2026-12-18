import { supabase } from "@/integrations/supabase";
import type { Tables } from "@/integrations/supabase";
import {
  hasInvalidCouponData,
  sanitizeCouponCount,
} from "@/core/business/services/couponDiscount";
import { logger } from "@/shared/utils/logger";
import { buildSafeOrILikeFilters } from "@/shared/utils/sqlSanitization";

type ErrorLike = { message?: string | null; code?: string | null } | null;

type QueryPayload<TRow> = {
  data: TRow[] | null;
  error: ErrorLike;
  count?: number | null;
};

type TableClient<TRow> = PromiseLike<QueryPayload<TRow>> & {
  select(columns?: string, options?: { count?: "exact"; head?: boolean }): TableClient<TRow>;
  update(values: Record<string, unknown>): TableClient<TRow>;
  delete(): TableClient<TRow>;
  eq(column: string, value: unknown): TableClient<TRow>;
  ilike(column: string, pattern: string): TableClient<TRow>;
  or(filters: string): TableClient<TRow>;
  not(column: string, operator: string, value: unknown): TableClient<TRow>;
  lte(column: string, value: unknown): TableClient<TRow>;
  order(column: string, options?: { ascending: boolean }): TableClient<TRow>;
  range(from: number, to: number): TableClient<TRow>;
};

type AdminCouponsDbClient = {
  from<TRow = Record<string, unknown>>(table: string): TableClient<TRow>;
};

const db = supabase as unknown as AdminCouponsDbClient;

export interface CouponData {
  id: string;
  codigo: string;
  titulo?: string;
  description?: string | null;
  desconto: string;
  tipo?: string | null;
  tipo_desconto?: string | null;
  max_usos?: number | null;
  usos?: number | null;
  usos_count?: number | null;
  is_active: boolean;
  validade?: string | null;
  created_at?: string;
  updated_at?: string;
  business_name?: string | null;
  business_logo?: string | null;
  neighborhood?: string | null;
  // Linha com desconto/contagem invalidos no banco (SSOT
  // couponDiscount). A leitura saneia os numeros exibidos, mas o
  // painel precisa saber que a linha esta suja para nao exibir o
  // cupom como "Ativo" saudavel.
  invalid_data: boolean;
}

export type AdminCouponStatusFilter = "active" | "inactive" | "expired";

export interface CouponsListResult {
  data: CouponData[];
  total: number;
  page: number;
  totalPages: number;
}

type CouponRow = Tables<"coupons">;

// Leitura fail-closed (SSOT couponDiscount, pagamentos onda 24):
// contagem presente-mas-invalida (negativa, fracionaria, NaN) nunca
// chega crua na tela — usos invalido vira 0 e max_usos invalido
// vira null (sem limite exibido, nunca um numero inventado), e a
// linha suja segue marcada em invalid_data.
function mapCoupon(row: CouponRow): CouponData {
  return {
    ...row,
    tipo_desconto: row.tipo,
    usos: sanitizeCouponCount(row.usos) ?? 0,
    usos_count: sanitizeCouponCount(row.usos) ?? 0,
    max_usos: sanitizeCouponCount(row.max_usos),
    invalid_data: hasInvalidCouponData(row),
  };
}

// Superficie viva do painel e listar/alternar/excluir. Os metodos
// sem consumidor (stats, detalhe, criar, editar, ativos) foram
// removidos na onda 286: stats somava uma leitura sem limite
// (truncada em silencio pelo teto do PostgREST) e "ativos"
// devolvia cupom vencido como ativo. Criar/editar cupom e fluxo
// da empresa (business.admin), nao do painel admin.
class AdminCouponsServiceClass {
  async getAllCoupons(options: {
    page?: number;
    limit?: number;
    search?: string;
    status?: string;
  }): Promise<CouponsListResult> {
    try {
      const page = options.page ?? 1;
      const limit = options.limit ?? 20;
      if (!Number.isInteger(page) || page < 1) {
        throw new Error("Pagina invalida.");
      }
      if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
        throw new Error("Limite de pagina invalido.");
      }
      const offset = (page - 1) * limit;

      // Filtro desconhecido ou busca nao aplicavel nunca viram
      // "sem filtro" em silencio: a tela mostraria todos os cupons
      // como se fossem o resultado do filtro pedido. Validar antes
      // de tocar o banco.
      if (
        options.status !== undefined &&
        options.status !== "active" &&
        options.status !== "inactive" &&
        options.status !== "expired"
      ) {
        throw new Error("Filtro de status invalido.");
      }
      // Busca pelo SSOT (348B): codigo + titulo/descricao + empresa,
      // um .or() por termo com variante sem acento. Busca informada
      // mas impesquisavel falha fechado antes de consultar.
      const searchFilters = options.search?.trim()
        ? buildSafeOrILikeFilters(
            ["codigo", "titulo", "description", "business_name"],
            options.search,
          )
        : [];
      if (options.search?.trim() && searchFilters.length === 0) {
        // Busca só com curingas recusa (onda 286): listar todos ou
        // fingir vazio seriam os dois desonestos.
        throw new Error("Busca invalida.");
      }

      let query = db.from<CouponRow>("coupons").select("*", { count: "exact" });

      if (options.status !== undefined) {
        const nowIso = new Date().toISOString();
        if (options.status === "active") {
          query = query
            .eq("is_active", true)
            .or(`validade.is.null,validade.gt.${nowIso}`);
        } else if (options.status === "inactive") {
          query = query.eq("is_active", false);
        } else {
          query = query.not("validade", "is", null).lte("validade", nowIso);
        }
      }

      for (const searchFilter of searchFilters) {
        query = query.or(searchFilter);
      }

      const { data, error, count } = await query
        .order("created_at", { ascending: false })
        .range(offset, offset + limit - 1);

      if (error) throw error;
      if (!Array.isArray(data) || typeof count !== "number") {
        throw new Error("Resposta invalida ao listar cupons.");
      }

      return {
        data: data.map(mapCoupon),
        total: count,
        page,
        totalPages: Math.ceil(count / limit),
      };
    } catch (error) {
      logger.error("Error in AdminCouponsService.getAllCoupons", error);
      throw error;
    }
  }

  async deleteCoupon(id: string): Promise<boolean> {
    try {
      // Confirmar a linha afetada (onda 12): sem .select(), 0 linhas com
      // error=null fingia cupom excluido.
      const { data, error } = await db
        .from<CouponRow>("coupons")
        .delete()
        .eq("id", id)
        .select("id");
      if (error) throw error;
      if (!Array.isArray(data) || data.length === 0)
        throw new Error("Cupom nao encontrado ou sem permissao para excluir.");
      return true;
    } catch (error) {
      logger.error("Error in AdminCouponsService.deleteCoupon", error);
      throw error;
    }
  }

  async toggleActive(id: string, isActive: boolean): Promise<boolean> {
    try {
      const { data, error } = await db
        .from<CouponRow>("coupons")
        .update({ is_active: isActive })
        .eq("id", id)
        .select("id");

      if (error) throw error;
      if (!Array.isArray(data) || data.length === 0)
        throw new Error("Cupom nao encontrado ou sem permissao para alternar.");
      return true;
    } catch (error) {
      logger.error("Error in AdminCouponsService.toggleActive", error);
      throw error;
    }
  }
}

export const adminCouponsService = new AdminCouponsServiceClass();
