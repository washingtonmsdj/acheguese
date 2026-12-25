import { extractErrorMessage } from "@/shared/utils/friendlyError";
/**
 * BusinessHoursService — SSOT canônico de horários de funcionamento
 *
 * Centraliza toda a lógica de negócio de horários.
 * Hooks e componentes NÃO acessam Supabase diretamente — consomem este service.
 *
 * Responsabilidades:
 * - CRUD de horários padrão
 * - CRUD de exceções
 * - Configuração operacional
 * - Verificação de status (aberto/fechado)
 * - Cálculo de próximo horário
 */
import { logger } from '@/shared/utils/logger';
import { fetchAllRows, fetchAllRowsInChunks } from '@/shared/utils/exhaustiveRead';
import {
  isRealCalendarDate,
  normalizeBusinessTime,
  validateBusinessDayHours,
} from '@/shared/validation/businessHoursShape';
import { supabase } from '@/integrations/supabase';

type QueryError = { message?: string | null };

type QueryArrayResult<T> = {
  data: T[] | null;
  error: QueryError | null;
};

type QuerySingleResult<T> = {
  data: T | null;
  error: QueryError | null;
};

type QueryBuilder<T extends object> = PromiseLike<QueryArrayResult<T>> & {
  select(columns?: string): QueryBuilder<T>;
  eq(column: string, value: unknown): QueryBuilder<T>;
  in(column: string, values: readonly unknown[]): QueryBuilder<T>;
  order(column: string, options?: { ascending?: boolean }): QueryBuilder<T>;
  range(from: number, to: number): QueryBuilder<T>;
  delete(): QueryBuilder<T>;
  upsert(
    values: Record<string, unknown> | Array<Record<string, unknown>>,
    options?: { onConflict?: string },
  ): QueryBuilder<T>;
  single(): Promise<QuerySingleResult<T>>;
  maybeSingle(): Promise<QuerySingleResult<T>>;
};

type RpcResult<T> = {
  data: T | null;
  error: QueryError | null;
};

type BusinessHoursDbClient = {
  from<T extends object>(table: string): QueryBuilder<T>;
  rpc<T>(fn: string, params?: Record<string, unknown>): Promise<RpcResult<T>>;
};

type BusinessTemporarilyClosedRow = {
  business_id: string | null;
  is_temporarily_closed: boolean | null;
  temporarily_closed_until: string | null;
};

const businessHoursDb = supabase as unknown as BusinessHoursDbClient;

// Shape canonico: porta unica em shared/validation/businessHoursShape
// (schema + broker + este service). Erro sem `message` nunca vira
// `error: undefined` (falsy = sucesso p/ os hooks).

function queryErrorMessage(error: QueryError, fallback: string): string {
  return typeof error.message === 'string' && error.message ? error.message : fallback;
}


const BUSINESS_OPERATION_CONFIG_COLUMNS = [
  "id",
  "business_id",
  "accepts_pickup",
  "accepts_delivery",
  "accepts_dine_in",
  "uses_own_delivery",
  "uses_platform_delivery",
  "preparation_time_min",
  "advance_order_hours",
  "is_temporarily_closed",
  "temporarily_closed_reason",
  "temporarily_closed_until",
  "created_at",
  "updated_at",
].join(",");

// ── Tipos ─────────────────────────────────────────────────────────────────

export interface ServiceResult<T> {
  data: T | null;
  error: string | null;
}

export interface BusinessHours {
  id: string;
  business_id: string;
  day_of_week: number; // 0=domingo, 6=sábado
  opens_at: string; // HH:MM
  closes_at: string; // HH:MM
  is_closed: boolean;
  created_at: string;
  updated_at: string;
}

export interface BusinessHoursException {
  id: string;
  business_id: string;
  date: string; // YYYY-MM-DD
  opens_at: string | null; // HH:MM
  closes_at: string | null; // HH:MM
  is_closed: boolean;
  reason: string | null;
  created_at: string;
}

export interface BusinessOperationConfig {
  id: string;
  business_id: string;
  accepts_pickup: boolean;
  accepts_delivery: boolean;
  accepts_dine_in: boolean;
  uses_own_delivery: boolean;
  uses_platform_delivery: boolean;
  preparation_time_min: number;
  advance_order_hours: number | null;
  is_temporarily_closed: boolean;
  temporarily_closed_reason: string | null;
  temporarily_closed_until: string | null;
  created_at: string;
  updated_at: string;
}

export interface BusinessStatus {
  // Tri-estado (onda 22): null = RPC sem retorno. Sem config/linha a
  // RPC ainda retorna false (desconhecido SQL e D2 pos-#660).
  isOpen: boolean | null;
  nextOpening: {
    date: string;
    opens_at: string;
    closes_at: string;
    is_exception: boolean;
    reason?: string;
  } | null;
}

export const DAY_NAMES = [
  'Domingo',
  'Segunda-feira',
  'Terça-feira',
  'Quarta-feira',
  'Quinta-feira',
  'Sexta-feira',
  'Sábado',
];

// ── Service ───────────────────────────────────────────────────────────────

export const BusinessHoursService = {
  
  // ══════════════════════════════════════════════════════════════════════════
  // HORÁRIOS PADRÃO
  // ══════════════════════════════════════════════════════════════════════════
  
  /**
   * Lista horários padrão de uma empresa
   */
  async listHours(businessId: string): Promise<ServiceResult<BusinessHours[]>> {
    try {
      const { data, error } = await businessHoursDb
        .from<BusinessHours>('business_hours')
        .select('*')
        .eq('business_id', businessId)
        .order('day_of_week', { ascending: true });

      if (error) {
        logger.error('[BusinessHoursService] listHours error', error);
        return { data: null, error: queryErrorMessage(error, 'Business hours request failed') };
      }

      return { data: data ?? [], error: null };
    } catch (err) {
      const msg = extractErrorMessage(err);
      return { data: null, error: msg };
    }
  },

  /**
   * Lista horários de varias empresas em lote (portal/listas).
   * Leitura exaustiva por lote de ids: sem truncamento silencioso.
   */
  async listHoursForBusinesses(
    businessIds: string[],
  ): Promise<ServiceResult<BusinessHours[]>> {
    const ids = [...new Set(businessIds)].filter(Boolean);
    if (ids.length === 0) {
      return { data: [], error: null };
    }
    try {
      const { data, error } = await fetchAllRowsInChunks<BusinessHours, string>(
        ids,
        (chunk, from, to) =>
          businessHoursDb
            .from<BusinessHours>('business_hours')
            .select('*')
            .in('business_id', chunk)
            .order('business_id', { ascending: true })
            .order('day_of_week', { ascending: true })
            .range(from, to),
      );
      if (error) {
        logger.error('[BusinessHoursService] listHoursForBusinesses error', error);
        return { data: null, error: error.message ?? 'Error fetching business_hours' };
      }
      return { data: data ?? [], error: null };
    } catch (err) {
      const msg = extractErrorMessage(err);
      return { data: null, error: msg };
    }
  },

  /**
   * Define ou atualiza horário de um dia específico
   */
  async setDayHours(input: {
    business_id: string;
    day_of_week: number;
    opens_at: string;
    closes_at: string;
    is_closed?: boolean;
  }): Promise<ServiceResult<BusinessHours>> {
    const validated = validateBusinessDayHours(input);
    if ('error' in validated) return { data: null, error: validated.error };
    try {
      const { data, error } = await businessHoursDb
        .from<BusinessHours>('business_hours')
        .upsert({
          business_id: input.business_id,
          day_of_week: input.day_of_week,
          opens_at: validated.opens_at,
          closes_at: validated.closes_at,
          is_closed: input.is_closed ?? false,
        }, {
          onConflict: 'business_id,day_of_week',
        })
        .select()
        .single();

      if (error) {
        logger.error('[BusinessHoursService] setDayHours error', error);
        return { data: null, error: queryErrorMessage(error, 'Business hours request failed') };
      }
      if (!data) {
        return { data: null, error: 'Horário não confirmado ao salvar.' };
      }

      return { data, error: null };
    } catch (err) {
      const msg = extractErrorMessage(err);
      return { data: null, error: msg };
    }
  },

  /**
   * Define horários em lote (todos os dias de uma vez)
   */
  async setBulkHours(
    businessId: string,
    hours: Array<{
      day_of_week: number;
      opens_at: string;
      closes_at: string;
      is_closed: boolean;
    }>
  ): Promise<ServiceResult<boolean>> {
    if (hours.length === 0) {
      return { data: null, error: 'Invalid opening hours: empty bulk update' };
    }
    if (new Set(hours.map((h) => h.day_of_week)).size !== hours.length) {
      return { data: null, error: 'Invalid opening hours: duplicated day_of_week' };
    }
    const records = [];
    for (const h of hours) {
      const validated = validateBusinessDayHours(h);
      if ('error' in validated) return { data: null, error: validated.error };
      records.push({
        business_id: businessId,
        day_of_week: h.day_of_week,
        opens_at: validated.opens_at,
        closes_at: validated.closes_at,
        is_closed: h.is_closed,
      });
    }
    try {
      const { data, error } = await businessHoursDb
        .from<BusinessHours>('business_hours')
        .upsert(records, {
          onConflict: 'business_id,day_of_week',
        })
        .select('day_of_week');

      if (error) {
        logger.error('[BusinessHoursService] setBulkHours error', error);
        return { data: null, error: queryErrorMessage(error, 'Business hours request failed') };
      }
      // Sem confirmar as linhas, RLS filtrando vira sucesso falso (I-E2).
      if (!data || data.length !== records.length) {
        return { data: null, error: 'Business hours bulk update did not affect every day' };
      }

      return { data: true, error: null };
    } catch (err) {
      const msg = extractErrorMessage(err);
      return { data: null, error: msg };
    }
  },

  // ══════════════════════════════════════════════════════════════════════════
  // EXCEÇÕES
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Lista exceções de horário
   */
  async listExceptions(businessId: string): Promise<ServiceResult<BusinessHoursException[]>> {
    try {
      // Excecoes nao tem teto de 7 como o semanal: paginar ate esgotar
      // (ordem total date+id), erro de pagina = erro total (I-P1/I-P3).
      const { data, error } = await fetchAllRows<BusinessHoursException>((from, to) =>
        businessHoursDb
          .from<BusinessHoursException>('business_hours_exceptions')
          .select('*')
          .eq('business_id', businessId)
          .order('date', { ascending: true })
          .order('id', { ascending: true })
          .range(from, to),
      );

      if (error) {
        logger.error('[BusinessHoursService] listExceptions error', error);
        return { data: null, error: queryErrorMessage(error, 'Business hours request failed') };
      }

      return { data: data ?? [], error: null };
    } catch (err) {
      const msg = extractErrorMessage(err);
      return { data: null, error: msg };
    }
  },

  /**
   * Cria ou atualiza uma exceção
   */
  async setException(input: {
    business_id: string;
    date: string;
    opens_at?: string;
    closes_at?: string;
    is_closed: boolean;
    reason?: string;
  }): Promise<ServiceResult<BusinessHoursException>> {
    if (!isRealCalendarDate(input.date)) {
      return { data: null, error: 'Invalid exception date: expected a real YYYY-MM-DD date' };
    }
    // Aberta sem os dois horarios cai no semanal em silencio na RPC;
    // fechada guarda null/null (is_closed e a autoridade, sem faixa morta).
    let opensAt: string | null = null;
    let closesAt: string | null = null;
    if (!input.is_closed) {
      opensAt = normalizeBusinessTime(input.opens_at);
      closesAt = normalizeBusinessTime(input.closes_at);
      if (!opensAt || !closesAt) {
        return { data: null, error: 'Invalid exception hours: open exception needs opens_at and closes_at as HH:MM' };
      }
      if (opensAt === closesAt) {
        return { data: null, error: 'Invalid exception hours: opens_at equals closes_at for an open exception' };
      }
    }
    try {
      const { data, error } = await businessHoursDb
        .from<BusinessHoursException>('business_hours_exceptions')
        .upsert({
          business_id: input.business_id,
          date: input.date,
          opens_at: opensAt,
          closes_at: closesAt,
          is_closed: input.is_closed,
          reason: input.reason || null,
        }, {
          onConflict: 'business_id,date',
        })
        .select()
        .single();

      if (error) {
        logger.error('[BusinessHoursService] setException error', error);
        return { data: null, error: queryErrorMessage(error, 'Business hours request failed') };
      }
      if (!data) {
        return { data: null, error: 'Exceção não confirmada ao salvar.' };
      }

      return { data, error: null };
    } catch (err) {
      const msg = extractErrorMessage(err);
      return { data: null, error: msg };
    }
  },

  /**
   * Deleta uma exceção
   */
  async deleteException(exceptionId: string): Promise<ServiceResult<boolean>> {
    try {
      // Sem .select(), RLS filtrando a linha devolve error=null e 0 linhas:
      // sucesso falso. Confirmar a linha afetada (padrao onda 12).
      const { data, error } = await businessHoursDb
        .from<BusinessHoursException>('business_hours_exceptions')
        .delete()
        .eq('id', exceptionId)
        .select('id');

      if (error) {
        logger.error('[BusinessHoursService] deleteException error', error);
        return { data: null, error: queryErrorMessage(error, 'Business hours request failed') };
      }

      if (!data?.length) {
        return { data: null, error: 'Business hours exception not found' };
      }

      return { data: true, error: null };
    } catch (err) {
      const msg = extractErrorMessage(err);
      return { data: null, error: msg };
    }
  },

  // ══════════════════════════════════════════════════════════════════════════
  // CONFIGURAÇÃO OPERACIONAL
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Busca configuração operacional
   */
  async getOperationConfig(businessId: string): Promise<ServiceResult<BusinessOperationConfig>> {
    try {
      const { data, error } = await businessHoursDb
        .from<BusinessOperationConfig>('business_operation_config')
        .select(BUSINESS_OPERATION_CONFIG_COLUMNS)
        .eq('business_id', businessId)
        .maybeSingle();

      if (error) {
        logger.error('[BusinessHoursService] getOperationConfig error', error);
        return { data: null, error: queryErrorMessage(error, 'Business hours request failed') };
      }

      return { data, error: null };
    } catch (err) {
      const msg = extractErrorMessage(err);
      return { data: null, error: msg };
    }
  },

  /**
   * Retorna IDs de empresas temporariamente fechadas no momento.
   */
  async listTemporarilyClosedBusinessIds(
    businessIds: string[],
  ): Promise<ServiceResult<string[]>> {
    try {
      if (businessIds.length === 0) {
        return { data: [], error: null };
      }

      const uniqueIds = [...new Set(businessIds)];
      const { data, error } = await fetchAllRowsInChunks<BusinessTemporarilyClosedRow, string>(
        uniqueIds,
        (chunk, from, to) =>
          businessHoursDb
            .from<BusinessTemporarilyClosedRow>("business_operation_config")
            .select("business_id, is_temporarily_closed, temporarily_closed_until")
            .in("business_id", chunk)
            .eq("is_temporarily_closed", true)
            .order("business_id", { ascending: true })
            .range(from, to),
      );

      if (error) {
        logger.error("[BusinessHoursService] listTemporarilyClosedBusinessIds error", error);
        return { data: null, error: queryErrorMessage(error, 'Business hours request failed') };
      }

      if (!data) {
        const msg = "listTemporarilyClosedBusinessIds: resposta vazia do banco";
        logger.error("[BusinessHoursService] listTemporarilyClosedBusinessIds empty response", new Error(msg));
        return { data: null, error: msg };
      }
      const now = Date.now();
      const ids: string[] = [];
      for (const row of data) {
        if (typeof row.business_id !== "string" || row.business_id.length === 0) {
          const msg = "listTemporarilyClosedBusinessIds: linha fechada sem business_id";
          logger.error("[BusinessHoursService] listTemporarilyClosedBusinessIds malformed row", new Error(msg));
          return { data: null, error: msg };
        }
        const until = row.temporarily_closed_until
          ? new Date(row.temporarily_closed_until).getTime()
          : null;
        if (until === null || !Number.isFinite(until) || until > now) ids.push(row.business_id);
      }

      return { data: [...new Set(ids)], error: null };
    } catch (err) {
      const msg = extractErrorMessage(err);
      return { data: null, error: msg };
    }
  },

  /**
   * Cria ou atualiza configuração operacional
   */
  async setOperationConfig(input: {
    business_id: string;
    accepts_pickup?: boolean;
    accepts_delivery?: boolean;
    accepts_dine_in?: boolean;
    uses_own_delivery?: boolean;
    uses_platform_delivery?: boolean;
    preparation_time_min?: number;
    advance_order_hours?: number | null;
    is_temporarily_closed?: boolean;
    temporarily_closed_reason?: string | null;
    temporarily_closed_until?: string | null;
  }): Promise<ServiceResult<BusinessOperationConfig>> {
    if (
      input.preparation_time_min !== undefined &&
      (!Number.isInteger(input.preparation_time_min) || input.preparation_time_min < 0)
    ) {
      return { data: null, error: 'Invalid preparation_time_min: expected a non-negative integer' };
    }
    if (
      input.advance_order_hours !== undefined &&
      input.advance_order_hours !== null &&
      (!Number.isInteger(input.advance_order_hours) || input.advance_order_hours < 0)
    ) {
      return { data: null, error: 'Invalid advance_order_hours: expected a non-negative integer or null' };
    }
    if (
      input.temporarily_closed_until !== undefined &&
      input.temporarily_closed_until !== null &&
      !Number.isFinite(new Date(input.temporarily_closed_until).getTime())
    ) {
      return { data: null, error: 'Invalid temporarily_closed_until: expected a valid date-time or null' };
    }
    // Payload parcial: campo omitido nao volta ao default (o hook expoe
    // Partial<>; defaults do banco cobrem o insert, update so toca o
    // que veio). Null explicito continua limpando o campo.
    const payload: Record<string, unknown> = { business_id: input.business_id };
    for (const key of [
      'accepts_pickup',
      'accepts_delivery',
      'accepts_dine_in',
      'uses_own_delivery',
      'uses_platform_delivery',
      'preparation_time_min',
      'advance_order_hours',
      'is_temporarily_closed',
      'temporarily_closed_reason',
      'temporarily_closed_until',
    ] as const) {
      if (input[key] !== undefined) payload[key] = input[key];
    }
    try {
      // Input é parcial (hook expõe Partial): campo omitido preserva o valor
      // salvo; default só vale para config nova. Preencher default em update
      // parcial apagava delivery/fechamento temporário/preparo em silêncio.
      // Erro ao ler a config atual bloqueia: erro ≠ sem config.
      const current = await this.getOperationConfig(input.business_id);
      if (current.error) {
        return { data: null, error: current.error };
      }

      const { data, error } = await businessHoursDb
        .from<BusinessOperationConfig>('business_operation_config')
        .upsert(payload, {
          onConflict: 'business_id',
        })
        .select(BUSINESS_OPERATION_CONFIG_COLUMNS)
        .single();

      if (error) {
        logger.error('[BusinessHoursService] setOperationConfig error', error);
        return { data: null, error: queryErrorMessage(error, 'Business hours request failed') };
      }
      if (!data) {
        return { data: null, error: 'Configuração não confirmada ao salvar.' };
      }

      return { data, error: null };
    } catch (err) {
      const msg = extractErrorMessage(err);
      return { data: null, error: msg };
    }
  },

  // ══════════════════════════════════════════════════════════════════════════
  // STATUS E VERIFICAÇÕES
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Verifica se empresa está aberta agora
   */
  async isOpenNow(businessId: string): Promise<ServiceResult<boolean>> {
    try {
      const { data, error } = await businessHoursDb.rpc<boolean>('is_business_open_now', {
        p_business_id: businessId,
      });

      if (error) {
        logger.error('[BusinessHoursService] isOpenNow error', error);
        return { data: null, error: queryErrorMessage(error, 'Business hours request failed') };
      }
      if (typeof data !== 'boolean') {
        return { data: null, error: 'Business open status unavailable' };
      }

      return { data, error: null };
    } catch (err) {
      const msg = extractErrorMessage(err);
      return { data: null, error: msg };
    }
  },

  /**
   * Retorna próximo horário de abertura
   */
  async getNextOpening(businessId: string): Promise<ServiceResult<BusinessStatus['nextOpening']>> {
    try {
      const { data, error } = await businessHoursDb.rpc<BusinessStatus['nextOpening']>('get_next_opening_time', {
        p_business_id: businessId,
      });

      if (error) {
        logger.error('[BusinessHoursService] getNextOpening error', error);
        return { data: null, error: queryErrorMessage(error, 'Business hours request failed') };
      }

      return { data, error: null };
    } catch (err) {
      const msg = extractErrorMessage(err);
      return { data: null, error: msg };
    }
  },

  /**
   * Retorna status completo (aberto + próximo horário)
   */
  async getStatus(businessId: string): Promise<ServiceResult<BusinessStatus>> {
    try {
      const [isOpenResult, nextOpeningResult] = await Promise.all([
        this.isOpenNow(businessId),
        this.getNextOpening(businessId),
      ]);

      if (isOpenResult.error) {
        return { data: null, error: isOpenResult.error };
      }

      if (nextOpeningResult.error) {
        return { data: null, error: nextOpeningResult.error };
      }

      return {
        data: {
          isOpen: isOpenResult.data ?? null,
          nextOpening: nextOpeningResult.data,
        },
        error: null,
      };
    } catch (err) {
      const msg = extractErrorMessage(err);
      return { data: null, error: msg };
    }
  },
};
