import { supabase } from "@/integrations/supabase";
import type { Tables, TablesInsert } from "@/integrations/supabase";
import {
  hasInvalidCouponData,
  isCouponDiscountValid,
  isInvalidCouponCount,
  sanitizeCouponCount,
} from "@/core/business/services/couponDiscount";
import { logger } from "@/shared/utils/logger";
import { buildSafeILikePattern } from "@/shared/utils/sqlSanitization";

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

type TableClient<TRow> = PromiseLike<QueryPayload<TRow>> & {
  select(columns?: string, options?: { count?: "exact"; head?: boolean }): TableClient<TRow>;
  insert(values: Record<string, unknown> | readonly Record<string, unknown>[]): TableClient<TRow>;
  update(values: Record<string, unknown>): TableClient<TRow>;
  delete(): TableClient<TRow>;
  eq(column: string, value: unknown): TableClient<TRow>;
  ilike(column: string, pattern: string): TableClient<TRow>;
  order(column: string, options?: { ascending: boolean }): TableClient<TRow>;
  range(from: number, to: number): TableClient<TRow>;
  maybeSingle(): Promise<SingleQueryPayload<TRow>>;
  single(): Promise<SingleQueryPayload<TRow>>;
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
  valor_minimo?: number;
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
}

export interface CouponsStats {
  total: number;
  active: number;
  expired: number;
  totalUsage: number;
  invalidRows: number;
}

export interface CouponsListResult {
  data: CouponData[];
  total: number;
  page: number;
  totalPages: number;
}

type CouponRow = Tables<"coupons">;
type CouponInsert = TablesInsert<"coupons">;

// Leitura fail-closed (SSOT couponDiscount, pagamentos onda 24):
// contagem presente-mas-invalida (negativa, fracionaria, NaN) nunca
// chega crua na tela/estatistica — usos invalido vira 0 e max_usos
// invalido vira null (sem limite exibido, nunca um numero inventado).
// O desconto e texto de exibicao e segue como esta gravado; quem
// decide validade e isCouponDiscountValid (stats contam a linha em
// invalidRows e a escrita recusa gravar desconto invalido).
function mapCoupon(row: CouponRow): CouponData {
  return {
    ...row,
    tipo_desconto: row.tipo,
    usos: sanitizeCouponCount(row.usos) ?? 0,
    usos_count: sanitizeCouponCount(row.usos) ?? 0,
    max_usos: sanitizeCouponCount(row.max_usos),
  };
}

function parseCouponValidity(validade: string | null | undefined): number | null {
  if (!validade) return null;
  const time = Date.parse(validade);
  return Number.isNaN(time) ? null : time;
}

// Escrita fail-closed: desconto invalido pro tipo (percentual fora
// de 1-100, valor que nao parseia como dinheiro, texto vazio),
// contagem negativa/fracionaria ou validade que nao e data recusam
// a gravacao inteira antes de tocar o banco — nunca grava cru nem
// descarta o campo em silencio.
function assertValidCouponWrite(data: Partial<CouponData>): void {
  const tipo = data.tipo ?? data.tipo_desconto;
  if (
    data.desconto !== undefined &&
    !isCouponDiscountValid(data.desconto, tipo)
  ) {
    throw new Error("Desconto invalido para o tipo de cupom.");
  }
  if (isInvalidCouponCount(data.max_usos)) {
    throw new Error("Limite de usos invalido.");
  }
  if (isInvalidCouponCount(data.usos) || isInvalidCouponCount(data.usos_count)) {
    throw new Error("Contagem de usos invalida.");
  }
  if (
    data.validade !== undefined &&
    data.validade !== null &&
    parseCouponValidity(data.validade) === null
  ) {
    throw new Error("Validade invalida.");
  }
}

function toCouponWrite(data: Partial<CouponData>): Partial<CouponInsert> {
  const record: Partial<CouponInsert> = {};
  if (data.codigo !== undefined) record.codigo = data.codigo;
  if (data.titulo !== undefined) record.titulo = data.titulo;
  if (data.description !== undefined) record.description = data.description;
  if (data.desconto !== undefined) record.desconto = data.desconto;
  if (data.tipo !== undefined || data.tipo_desconto !== undefined) {
    record.tipo = data.tipo ?? data.tipo_desconto ?? null;
  }
  if (data.max_usos !== undefined) record.max_usos = data.max_usos;
  if (data.usos !== undefined || data.usos_count !== undefined) {
    record.usos = data.usos ?? data.usos_count ?? null;
  }
  if (data.is_active !== undefined) record.is_active = data.is_active;
  if (data.validade !== undefined) record.validade = data.validade;
  if (data.business_name !== undefined) record.business_name = data.business_name;
  if (data.business_logo !== undefined) record.business_logo = data.business_logo;
  if (data.neighborhood !== undefined) record.neighborhood = data.neighborhood;
  return record;
}

class AdminCouponsServiceClass {
  async getStats(): Promise<CouponsStats> {
    try {
      const { data, error } = await db
        .from<Pick<CouponRow, "is_active" | "usos" | "validade">>("coupons")
        .select("is_active, usos, validade");

      if (error) throw error;

      const now = Date.now();
      const rows = data || [];
      return {
        total: rows.length,
        active: rows.filter((coupon) => {
          const validity = parseCouponValidity(coupon.validade);
          return coupon.is_active && (validity === null || validity > now);
        }).length,
        expired: rows.filter((coupon) => {
          const validity = parseCouponValidity(coupon.validade);
          return !coupon.is_active || (validity !== null && validity <= now);
        }).length,
        totalUsage: rows.reduce(
          (sum, coupon) => sum + (sanitizeCouponCount(coupon.usos) ?? 0),
          0,
        ),
        invalidRows: rows.filter((coupon) => hasInvalidCouponData(coupon)).length,
      };
    } catch (error) {
      logger.error("Error in AdminCouponsService.getStats", error);
      throw error;
    }
  }

  async getAllCoupons(options: {
    page?: number;
    limit?: number;
    search?: string;
    status?: string;
  }): Promise<CouponsListResult> {
    try {
      const page = options.page || 1;
      const limit = options.limit || 20;
      const offset = (page - 1) * limit;

      let query = db.from<CouponRow>("coupons").select("*", { count: "exact" });

      if (options.status === "active") {
        query = query.eq("is_active", true);
      } else if (options.status === "inactive") {
        query = query.eq("is_active", false);
      }

      if (options.search) {
        const searchPattern = buildSafeILikePattern(options.search);
        if (searchPattern) {
          query = query.ilike("codigo", searchPattern);
        }
      }

      const { data, error, count } = await query
        .order("created_at", { ascending: false })
        .range(offset, offset + limit - 1);

      if (error) throw error;

      return {
        data: (data || []).map(mapCoupon),
        total: count || 0,
        page,
        totalPages: Math.ceil((count || 0) / limit),
      };
    } catch (error) {
      logger.error("Error in AdminCouponsService.getAllCoupons", error);
      throw error;
    }
  }

  async getCouponById(id: string): Promise<CouponData | null> {
    try {
      const { data, error } = await db
        .from<CouponRow>("coupons")
        .select("*")
        .eq("id", id)
        .maybeSingle();

      if (error) throw error;
      return data ? mapCoupon(data) : null;
    } catch (error) {
      logger.error("Error in AdminCouponsService.getCouponById", error);
      throw error;
    }
  }

  async createCoupon(data: Partial<CouponData>): Promise<CouponData> {
    try {
      assertValidCouponWrite({
        ...data,
        desconto: data.desconto ?? "",
      });
      const payload: CouponInsert = {
        codigo: data.codigo ?? "",
        titulo: data.titulo ?? "",
        desconto: data.desconto ?? "",
        usos: 0,
        is_active: data.is_active ?? true,
        ...toCouponWrite(data),
      };

      const { data: newCoupon, error } = await db
        .from<CouponRow>("coupons")
        .insert(payload)
        .select("*")
        .single();

      if (error) throw error;
      return mapCoupon(newCoupon);
    } catch (error) {
      logger.error("Error in AdminCouponsService.createCoupon", error);
      throw error;
    }
  }

  async updateCoupon(id: string, updates: Partial<CouponData>): Promise<CouponData | null> {
    try {
      assertValidCouponWrite(updates);
      const payload = toCouponWrite(updates);
      const { data, error } = await db
        .from<CouponRow>("coupons")
        .update(payload)
        .eq("id", id)
        .select("*")
        .single();

      if (error) throw error;
      return mapCoupon(data);
    } catch (error) {
      logger.error("Error in AdminCouponsService.updateCoupon", error);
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

  async getActiveCoupons(): Promise<CouponData[]> {
    try {
      const { data, error } = await db
        .from<CouponRow>("coupons")
        .select("*")
        .eq("is_active", true)
        .order("created_at", { ascending: false });

      if (error) throw error;
      return (data || []).map(mapCoupon);
    } catch (error) {
      logger.error("Error in AdminCouponsService.getActiveCoupons", error);
      throw error;
    }
  }
}

export const adminCouponsService = new AdminCouponsServiceClass();
