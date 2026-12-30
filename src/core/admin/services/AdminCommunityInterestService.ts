/**
 * AdminCommunityInterestService
 *
 * SSOT das leituras administrativas de `community_interest_registrations`.
 * A tabela vive em `supabase/migrations/20260809184409_create_authoritative_community_interest_registration.sql`
 * e ainda não foi promovida aos tipos gerados do Supabase — por isso usamos um
 * client tipado localmente, no mesmo padrão de AdminCommunityAlertsService.
 */

import { supabase } from "@/integrations/supabase";
import {
  buildSafeOrILikeFilter,
  sanitizeForILike,
} from "@/shared/utils/sqlSanitization";
import { logger } from "@/shared/utils/logger";
import { getFriendlyErrorMessage } from "@/shared/utils/friendlyError";

type ErrorLike = { message?: string | null; code?: string | null } | null;

type QueryPayload<TRow> = {
  data: TRow[] | null;
  error: ErrorLike;
  count?: number | null;
};

type TableClient<TRow> = PromiseLike<QueryPayload<TRow>> & {
  select(columns?: string, options?: { count?: "exact"; head?: boolean }): TableClient<TRow>;
  eq(column: string, value: unknown): TableClient<TRow>;
  or(filter: string): TableClient<TRow>;
  ilike(column: string, pattern: string): TableClient<TRow>;
  gte(column: string, value: unknown): TableClient<TRow>;
  lte(column: string, value: unknown): TableClient<TRow>;
  order(column: string, options?: { ascending: boolean }): TableClient<TRow>;
  range(from: number, to: number): TableClient<TRow>;
  limit(count: number): TableClient<TRow>;
  update(values: Record<string, unknown>): TableClient<TRow>;
};

type DbClient = {
  from<TRow = Record<string, unknown>>(table: string): TableClient<TRow>;
};

const db = supabase as unknown as DbClient;

export type CommunityInterestRole =
  | "morador"
  | "comerciante"
  | "prestador"
  | "visitante"
  | "outro";

export type CommunityInterestAdminStatus =
  | "new"
  | "reviewed"
  | "contacted"
  | "converted"
  | "discarded";

export interface CommunityInterestRegistration {
  id: string;
  community_id: string | null;
  community_slug: string | null;
  territory_path: string | null;
  full_name: string;
  email: string | null;
  phone: string | null;
  role: CommunityInterestRole;
  message: string | null;
  wants_updates: boolean;
  source: string | null;
  user_agent: string | null;
  turnstile_verified: boolean;
  user_id: string | null;
  admin_status: CommunityInterestAdminStatus | null;
  admin_notes: string | null;
  reviewed_at: string | null;
  reviewed_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface AdminCommunityInterestFilters {
  search?: string;
  communitySlug?: string;
  territoryPath?: string;
  role?: CommunityInterestRole;
  wantsUpdates?: boolean;
  fromDate?: string; // ISO date (YYYY-MM-DD)
  toDate?: string;   // ISO date (YYYY-MM-DD)
}

export interface AdminCommunityInterestListParams extends AdminCommunityInterestFilters {
  page?: number;
  pageSize?: number;
}

export interface AdminCommunityInterestListResult {
  items: CommunityInterestRegistration[];
  total: number;
  page: number;
  pageSize: number;
}

export interface AdminCommunityInterestStats {
  total: number;
  last7d: number;
  last30d: number;
  distinctCommunities: number;
  wantsUpdates: number;
}

export interface CommunityBreakdownRow {
  community_slug: string | null;
  territory_path: string | null;
  count: number;
}

function applyFilters<T>(
  query: TableClient<T>,
  filters: AdminCommunityInterestFilters,
): TableClient<T> {
  let q = query;
  // SSOT único de sanitização de busca (sem cópia inline): remove
  // wildcards SQL/PostgREST (`%`, `_`, `*`), separadores de `or(...)`
  // e aspas. Termo só-de-wildcard => filtro null => listagem sem
  // filtro de busca (mesmas linhas do match-all anterior, sem custo).
  const searchFilter = buildSafeOrILikeFilter(
    ["full_name", "email", "phone", "message"],
    filters.search,
  );
  if (searchFilter) {
    q = q.or(searchFilter);
  }
  if (filters.communitySlug && filters.communitySlug.trim().length > 0) {
    q = q.eq("community_slug", filters.communitySlug.trim());
  }
  const territoryTerm = filters.territoryPath
    ? sanitizeForILike(filters.territoryPath)
    : "";
  if (territoryTerm) {
    q = q.ilike("territory_path", `${territoryTerm.replace(/\/+$/, "")}/%`);
  }
  if (filters.role) {
    q = q.eq("role", filters.role);
  }
  if (typeof filters.wantsUpdates === "boolean") {
    q = q.eq("wants_updates", filters.wantsUpdates);
  }
  if (filters.fromDate) {
    q = q.gte("created_at", `${filters.fromDate}T00:00:00.000Z`);
  }
  if (filters.toDate) {
    q = q.lte("created_at", `${filters.toDate}T23:59:59.999Z`);
  }
  return q;
}

async function listRegistrations(
  params: AdminCommunityInterestListParams,
): Promise<AdminCommunityInterestListResult> {
  const page = Math.max(1, params.page ?? 1);
  const pageSize = Math.min(200, Math.max(5, params.pageSize ?? 25));
  const fromIdx = (page - 1) * pageSize;
  const toIdx = fromIdx + pageSize - 1;

  let query = db
    .from<CommunityInterestRegistration>("community_interest_registrations")
    .select("*", { count: "exact" });

  query = applyFilters(query, params);
  query = query.order("created_at", { ascending: false }).range(fromIdx, toIdx);

  const { data, error, count } = await query;
  if (error) {
    logger.error("AdminCommunityInterestService.list falhou", new Error(error.message ?? "unknown"), {
      component: "AdminCommunityInterestService",
    });
    // Onda 296A: erro de leitura nao e lista vazia — propagar para a
    // tela mostrar falha honesta em vez de "0 registro(s)".
    throw new Error(error.message ?? "unknown");
  }
  if (count === null || count === undefined) {
    // Count exato ausente = total desconhecido, nunca zero inventado.
    throw new Error("AdminCommunityInterestService.list sem count exato");
  }

  return {
    items: data ?? [],
    total: count,
    page,
    pageSize,
  };
}

export interface AdminCommunityInterestExportResult {
  items: CommunityInterestRegistration[];
  total: number;
  truncated: boolean;
}

// Admin onda 10b: o export era o ultimo caminho da tela com teto
// silencioso — uma unica consulta com limit(5000) e a tela
// declarando sucesso com o CSV incompleto alem do teto, sem
// total nem flag pra quem chamava saber. O export agora pagina
// ate esgotar o conjunto filtrado (mesmo desenho exaustivo da
// onda 9), com ordem estavel (created_at desc + desempate por
// id) e devolve o total exato do filtro: a tela declara o
// numero real exportado. O teto absoluto de seguranca continua
// existindo, mas volta como `truncated: true` explicito —
// nunca em silencio. Erro em qualquer pagina e falha honesta
// (rejeita): ou exporta tudo ou nao exporta nada, sem export
// parcial disfarcado de completo.
const EXPORT_PAGE_SIZE = 1000;
const EXPORT_SAFETY_LIMIT = 100_000;

async function exportAll(
  filters: AdminCommunityInterestFilters,
  safetyLimit = EXPORT_SAFETY_LIMIT,
): Promise<AdminCommunityInterestExportResult> {
  const cap =
    Number.isFinite(safetyLimit) && safetyLimit > 0
      ? Math.floor(safetyLimit)
      : EXPORT_SAFETY_LIMIT;

  const items: CommunityInterestRegistration[] = [];
  let total: number | null = null;
  let exhausted = false;
  let from = 0;

  for (;;) {
    let query = db
      .from<CommunityInterestRegistration>("community_interest_registrations")
      .select("*", { count: "exact" });
    query = applyFilters(query, filters);
    query = query
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(from, from + EXPORT_PAGE_SIZE - 1);

    const { data, error, count } = await query;
    if (error) {
      logger.error(
        "AdminCommunityInterestService.exportAll falhou",
        new Error(error.message ?? "unknown"),
        { component: "AdminCommunityInterestService" },
      );
      throw new Error(error.message ?? "unknown");
    }

    if (total === null) total = count ?? null;
    const page = data ?? [];
    items.push(...page);
    if (page.length < EXPORT_PAGE_SIZE) {
      exhausted = true;
      break;
    }
    if (items.length >= cap) break;
    from += EXPORT_PAGE_SIZE;
  }

  if (items.length > cap) items.length = cap;
  const resolvedTotal = total ?? items.length;
  const truncated = total !== null ? items.length < total : !exhausted;

  return { items, total: resolvedTotal, truncated };
}

// Admin onda 9: numeros derivados (comunidades distintas,
// contagens do breakdown) nunca nascem de uma janela com teto —
// a amostra limit(1000) do getStats e a janela limit(2000) do
// breakdown subcontavam em silencio alem do teto, enquanto os
// demais numeros vinham de count exato. A leitura derivada
// pagina com ordem estavel por id ate esgotar o conjunto
// filtrado (mesmo desenho das fontes por periodo da onda 6b).
const AGGREGATE_PAGE_SIZE = 1000;

async function fetchAllMatchingRows<TRow>(
  columns: string,
  filters: AdminCommunityInterestFilters,
): Promise<TRow[]> {
  const rows: TRow[] = [];
  let from = 0;

  for (;;) {
    let query = db
      .from<TRow>("community_interest_registrations")
      .select(columns);
    query = applyFilters(query, filters);
    query = query
      .order("id", { ascending: true })
      .range(from, from + AGGREGATE_PAGE_SIZE - 1);

    const { data, error } = await query;
    // Onda 296A: pagina que falha invalida a agregacao inteira —
    // propagar em vez de distinct=0 / breakdown vazio inventados.
    if (error) throw new Error(error.message ?? "unknown");

    const page = data ?? [];
    rows.push(...page);
    if (page.length < AGGREGATE_PAGE_SIZE) return rows;
    from += AGGREGATE_PAGE_SIZE;
  }
}

async function getStats(
  filters: AdminCommunityInterestFilters = {},
): Promise<AdminCommunityInterestStats> {
  const now = new Date();
  const d7 = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const d30 = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString();

  async function countWith(overrides: AdminCommunityInterestFilters = {}): Promise<number> {
    let query = db
      .from<CommunityInterestRegistration>("community_interest_registrations")
      .select("id", { count: "exact", head: true });
    query = applyFilters(query, { ...filters, ...overrides });
    const { count, error } = await query;
    // Onda 296A: contagem que falha e desconhecida, nao zero.
    if (error) throw new Error(error.message ?? "unknown");
    if (count === null || count === undefined) {
      throw new Error("AdminCommunityInterestService.getStats sem count exato");
    }
    return count;
  }

  const [total, last7d, last30d, wantsUpdates, sample] = await Promise.all([
    countWith(),
    countWith({ fromDate: d7.slice(0, 10) }),
    countWith({ fromDate: d30.slice(0, 10) }),
    countWith({ wantsUpdates: true }),
    fetchAllMatchingRows<{ community_slug: string | null }>(
      "community_slug",
      filters,
    ),
  ]);

  const distinctCommunities = new Set(
    sample
      .map((row) => (row.community_slug ?? "").trim())
      .filter((slug) => slug.length > 0),
  ).size;

  return { total, last7d, last30d, wantsUpdates, distinctCommunities };
}

async function getCommunityBreakdown(
  filters: AdminCommunityInterestFilters = {},
  limit = 20,
): Promise<CommunityBreakdownRow[]> {
  const data = await fetchAllMatchingRows<{
    community_slug: string | null;
    territory_path: string | null;
  }>("community_slug, territory_path", filters);

  const map = new Map<string, CommunityBreakdownRow>();
  for (const row of data) {
    const key = `${row.community_slug ?? ""}|${row.territory_path ?? ""}`;
    const existing = map.get(key);
    if (existing) {
      existing.count += 1;
    } else {
      map.set(key, {
        community_slug: row.community_slug,
        territory_path: row.territory_path,
        count: 1,
      });
    }
  }
  return Array.from(map.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, limit);
}

export interface UpdateRegistrationInput {
  admin_status?: CommunityInterestAdminStatus;
  admin_notes?: string | null;
  wants_updates?: boolean;
}

const ADMIN_STATUSES: readonly CommunityInterestAdminStatus[] = [
  "new",
  "reviewed",
  "contacted",
  "converted",
  "discarded",
];

async function updateRegistration(
  id: string,
  patch: UpdateRegistrationInput,
  reviewerUserId?: string | null,
): Promise<{ ok: boolean; error?: string }> {
  if (!id.trim()) {
    return { ok: false, error: "Registro nao informado" };
  }
  if (
    patch.admin_status !== undefined &&
    !ADMIN_STATUSES.includes(patch.admin_status)
  ) {
    return { ok: false, error: "Status de triagem invalido" };
  }
  const payload: Record<string, unknown> = { ...patch };
  if (patch.admin_status || patch.admin_notes !== undefined) {
    payload.reviewed_at = new Date().toISOString();
    if (reviewerUserId) payload.reviewed_by = reviewerUserId;
  }
  const query = db
    .from<CommunityInterestRegistration>("community_interest_registrations")
    .update(payload)
    .eq("id", id)
    .select("id,admin_status,admin_notes,wants_updates");
  const { data: rows, error } = await query;
  if (error) {
    logger.error(
      "AdminCommunityInterestService.update falhou",
      new Error(error.message ?? "unknown"),
      { component: "AdminCommunityInterestService", registrationId: id },
    );
    return { ok: false, error: getFriendlyErrorMessage(error, "Não foi possível concluir agora. Tente novamente.") };
  }
  if (!rows?.length) {
    return { ok: false, error: "Registro nao encontrado ou sem permissao" };
  }
  // Ack exato: sucesso so com a linha comandada e o estado comandado.
  // Linha de outro registro, duplicada ou com status/notas divergentes
  // nao prova a triagem — nunca vira "Registro atualizado".
  const [row] = rows;
  const ackMatches =
    rows.length === 1 &&
    row.id === id &&
    (patch.admin_status === undefined ||
      row.admin_status === patch.admin_status) &&
    (patch.admin_notes === undefined ||
      row.admin_notes === patch.admin_notes) &&
    (patch.wants_updates === undefined ||
      row.wants_updates === patch.wants_updates);
  if (!ackMatches) {
    logger.error(
      "AdminCommunityInterestService.update ack divergente",
      new Error("ack divergente"),
      { component: "AdminCommunityInterestService", registrationId: id },
    );
    return {
      ok: false,
      error: "Confirmacao divergente do registro; recarregue e confira o estado",
    };
  }
  return { ok: true };
}

export const adminCommunityInterestService = {
  list: listRegistrations,
  exportAll,
  getStats,
  getCommunityBreakdown,
  updateRegistration,
};

export type AdminCommunityInterestService = typeof adminCommunityInterestService;
