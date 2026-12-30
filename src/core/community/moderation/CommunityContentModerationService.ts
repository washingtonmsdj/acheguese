import { supabase } from "@/integrations/supabase";
import { COMMUNITY_RUNTIME_LIMITS } from "@/shared/constants/communityRuntime";
import type {
  ModerationFilters,
  ModerationStats,
  PendingComment,
  PendingPost,
} from "./types";

type SupabaseDynamicResult<TData> = {
  data: TData | null;
  error: unknown | null;
  count?: number | null;
};

type SupabaseDynamicQuery<TData> = PromiseLike<SupabaseDynamicResult<TData>> & {
  eq(column: string, value: unknown): SupabaseDynamicQuery<TData>;
  gte(column: string, value: unknown): SupabaseDynamicQuery<TData>;
  in(column: string, values: readonly unknown[]): SupabaseDynamicQuery<TData>;
  lt(column: string, value: unknown): SupabaseDynamicQuery<TData>;
  lte(column: string, value: unknown): SupabaseDynamicQuery<TData>;
  order(
    column: string,
    options?: { ascending?: boolean },
  ): SupabaseDynamicQuery<TData>;
  range(from: number, to: number): SupabaseDynamicQuery<TData>;
};

interface SupabaseDynamicClient {
  from(table: string): {
    select(
      columns: string,
      options?: { count?: "exact"; head?: boolean },
    ): SupabaseDynamicQuery<Record<string, unknown>[]>;
  };
}

type PendingPostReportRow = {
  id: string;
  content: string | null;
  type: string | null;
  images: unknown;
  author_profile_id: string;
  author_name: string | null;
  author_avatar: string | null;
  author_reputation: number | null;
  author_previous_reports: number | null;
  reports: unknown;
  reports_count: number | null;
  priority: number | null;
  created_at: string;
  status: string;
};

type PendingCommentReportRow = {
  id: string;
  content: string;
  author_profile_id: string;
  author_name: string | null;
  author_avatar: string | null;
  author_reputation: number | null;
  post_id: string;
  post_content: string | null;
  reports: unknown;
  reports_count: number | null;
  priority: number | null;
  created_at: string;
  status: string;
};

export interface PendingPage<TItem> {
  items: TItem[];
  nextPage?: number;
  /** Exact queue total from PostgREST count; null = unknown, never invented. */
  total: number | null;
  /**
   * True when more items exist (or may exist) beyond the navigable offset
   * ceiling. The queue must surface this instead of pretending it ended.
   */
  truncated: boolean;
}

/**
 * Single judge for queue pagination honesty, shared by posts and comments:
 * - known exact count drives nextPage/total;
 * - missing count with a full page still probes the next offset instead of
 *   silently freezing the queue at the first page;
 * - hitting the offset ceiling with items left is truncation, not the end.
 */
function pendingPageMeta({
  offset,
  pageSize,
  rowCount,
  count,
}: {
  offset: number;
  pageSize: number;
  rowCount: number;
  count: number | null | undefined;
}): Pick<PendingPage<never>, "nextPage" | "total" | "truncated"> {
  const total =
    typeof count === "number" && Number.isFinite(count) && count >= 0
      ? Math.trunc(count)
      : null;
  const nextOffset = offset + rowCount;
  const hasMore =
    total !== null ? nextOffset < total : rowCount === pageSize && rowCount > 0;
  const withinCeiling =
    nextOffset <= COMMUNITY_RUNTIME_LIMITS.MODERATION_QUEUE_OFFSET_MAX;
  return {
    total,
    truncated: hasMore && !withinCeiling,
    nextPage: hasMore && withinCeiling ? nextOffset : undefined,
  };
}

export type CommunityContentModerationDecision = "dismiss" | "hide" | "remove";

export interface CommunityContentReviewResult {
  targetType: "post" | "comment";
  targetId: string;
  decision: CommunityContentModerationDecision;
  affectedReports: number;
  alreadyReviewed: boolean;
}

type CommunityModerationStatsRow = {
  pending_posts: number | null;
  pending_comments: number | null;
  approved_reports: number | null;
  rejected_reports: number | null;
  hidden_content: number | null;
  removed_content: number | null;
};

function boundedInteger(
  value: number,
  minimum: number,
  maximum: number,
): number {
  if (!Number.isFinite(value)) return minimum;
  return Math.min(Math.max(Math.trunc(value), minimum), maximum);
}

function isCounter(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

function asReviewResult(
  value: unknown,
  expected: {
    targetType: "post" | "comment";
    targetId: string;
    decision: CommunityContentModerationDecision;
  },
): CommunityContentReviewResult {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Resposta invalida da moderacao comunitaria.");
  }

  // Ack exato: a RPC devolve o eco do pedido (tipo/alvo/decisao),
  // affected_reports inteiro >= 0 e already_reviewed booleano. Qualquer
  // divergencia e contrato quebrado — nunca sucesso sobre outro conteudo,
  // outra decisao, nem contagem/flag inventadas a partir de tipo errado.
  const row = value as Record<string, unknown>;
  if (
    row.target_type !== expected.targetType ||
    row.target_id !== expected.targetId ||
    row.decision !== expected.decision ||
    typeof row.affected_reports !== "number" ||
    !Number.isInteger(row.affected_reports) ||
    row.affected_reports < 0 ||
    typeof row.already_reviewed !== "boolean" ||
    // A RPC só devolve zero denúncias afetadas quando já estava revisado.
    (!row.already_reviewed && row.affected_reports === 0)
  ) {
    throw new Error("Contrato invalido da moderacao comunitaria.");
  }

  return {
    targetType: expected.targetType,
    targetId: expected.targetId,
    decision: expected.decision,
    affectedReports: row.affected_reports,
    alreadyReviewed: row.already_reviewed,
  };
}

function assertPendingPage(
  data: unknown,
  count: number | null | undefined,
  offset: number,
  pageSize: number,
  status: string | undefined,
  priorityOf: (row: Record<string, unknown>) => boolean,
): Record<string, unknown>[] {
  // Erro de leitura nao e fila limpa: payload ausente, total nao provado,
  // pagina maior que o comandado, duplicado ou linha fora do filtro
  // comandado invalidam a pagina em vez de afirmar total/fim da fila.
  if (!Array.isArray(data) || !isCounter(count) || data.length > pageSize) {
    throw new Error("Resposta invalida da fila de moderacao comunitaria.");
  }
  if (data.length === 0 && count > offset) {
    throw new Error("Resposta invalida da fila de moderacao comunitaria.");
  }
  if (data.length > 0 && count < offset + data.length) {
    throw new Error("Resposta invalida da fila de moderacao comunitaria.");
  }
  const seen = new Set<string>();
  for (const row of data as unknown[]) {
    if (!row || typeof row !== "object" || Array.isArray(row)) {
      throw new Error("Resposta invalida da fila de moderacao comunitaria.");
    }
    const record = row as Record<string, unknown>;
    if (
      typeof record.id !== "string" ||
      !record.id.trim() ||
      seen.has(record.id) ||
      typeof record.author_profile_id !== "string" ||
      !record.author_profile_id.trim() ||
      typeof record.status !== "string" ||
      !record.status.trim() ||
      (status !== undefined && record.status !== status) ||
      !priorityOf(record)
    ) {
      throw new Error("Resposta invalida da fila de moderacao comunitaria.");
    }
    seen.add(record.id);
  }
  return data as Record<string, unknown>[];
}

function priorityInRange(
  value: unknown,
  priority: "high" | "medium" | "low" | undefined,
  ranges: Record<"high" | "medium" | "low", (n: number) => boolean>,
): boolean {
  if (priority === undefined) return true;
  return typeof value === "number" && Number.isFinite(value) && ranges[priority](value);
}

function normalizeStatus(status: unknown): string | undefined {
  if (Array.isArray(status))
    return typeof status[0] === "string" ? status[0] : undefined;
  return typeof status === "string" ? status : undefined;
}

function normalizeImages(value: unknown): string[] {
  if (Array.isArray(value))
    return value.filter((item): item is string => typeof item === "string");
  return [];
}

function normalizeReports(value: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(value)) return value as Array<Record<string, unknown>>;
  return [];
}

function applyPostPriorityFilter(
  query: SupabaseDynamicQuery<Record<string, unknown>[]>,
  priority?: "high" | "medium" | "low",
) {
  if (priority === "high") return query.gte("priority", 50);
  if (priority === "medium")
    return query.gte("priority", 20).lt("priority", 50);
  if (priority === "low") return query.lt("priority", 20);
  return query;
}

function applyCommentPriorityFilter(
  query: SupabaseDynamicQuery<Record<string, unknown>[]>,
  priority?: "high" | "medium" | "low",
) {
  if (priority === "high") return query.gte("priority", 3);
  if (priority === "medium") return query.eq("priority", 2);
  if (priority === "low") return query.lte("priority", 1);
  return query;
}

function mapPendingPost(row: PendingPostReportRow): PendingPost {
  const reports = normalizeReports(row.reports);
  return {
    id: row.id,
    content: row.content ?? "",
    type: row.type ?? "post",
    images: normalizeImages(row.images),
    author_profile_id: row.author_profile_id,
    author_name: row.author_name ?? "Usuario",
    author_avatar: row.author_avatar ?? "",
    author_reputation: row.author_reputation ?? 0,
    author_previous_reports: row.author_previous_reports ?? 0,
    reports,
    reports_count: row.reports_count ?? reports.length,
    priority: row.priority ?? 0,
    created_at: row.created_at,
    status: row.status,
  };
}

function mapPendingComment(row: PendingCommentReportRow): PendingComment {
  const reports = normalizeReports(row.reports);
  return {
    id: row.id,
    content: row.content,
    author_profile_id: row.author_profile_id,
    author_name: row.author_name ?? "Usuario",
    author_avatar: row.author_avatar ?? "",
    post_id: row.post_id,
    reports,
    reports_count: row.reports_count ?? reports.length,
    priority: row.priority ?? 0,
    created_at: row.created_at,
    status: row.status,
    author: {
      reputation: row.author_reputation ?? 0,
    },
    post: {
      content: row.post_content ?? "",
    },
  } as PendingComment;
}

class CommunityContentModerationService {
  private db(): SupabaseDynamicClient {
    return supabase as unknown as SupabaseDynamicClient;
  }

  async getStats(): Promise<ModerationStats> {
    const { data, error } = await supabase.rpc(
      "get_community_moderation_stats",
    );
    if (error) throw error;

    // Sem linha ou contador inválido não é "fila vazia": inventar 0
    // afirmava ao moderador que não há nada pendente. Contrato quebrado
    // propaga como erro (a tela mostra erro + retry, nunca zero falso).
    const row = (Array.isArray(data) && data.length === 1 ? data[0] : null) as
      | CommunityModerationStatsRow
      | null
      | undefined;
    if (!row || typeof row !== "object") {
      throw new Error("Contrato invalido das estatisticas de moderacao.");
    }
    const count = (value: number | null): number => {
      if (
        typeof value !== "number" ||
        !Number.isFinite(value) ||
        value < 0
      ) {
        throw new Error("Contrato invalido das estatisticas de moderacao.");
      }
      return Math.trunc(value);
    };
    const pendingPosts = count(row.pending_posts);
    const pendingComments = count(row.pending_comments);
    const approvedReports = count(row.approved_reports);
    const rejectedReports = count(row.rejected_reports);
    const hiddenTotal = count(row.hidden_content);
    const removedTotal = count(row.removed_content);

    const resolvedTotal = approvedReports + rejectedReports;

    return {
      pending_reports: {
        posts: pendingPosts,
        comments: pendingComments,
        total: pendingPosts + pendingComments,
      },
      resolved_reports: {
        approved: approvedReports,
        rejected: rejectedReports,
        total: resolvedTotal,
      },
      content_actions: {
        hidden: hiddenTotal,
        removed: removedTotal,
        total: hiddenTotal + removedTotal,
      },
    };
  }

  async listPendingPosts({
    filters = {},
    offset,
    pageSize,
  }: {
    filters?: ModerationFilters;
    offset: number;
    pageSize: number;
  }): Promise<PendingPage<PendingPost>> {
    if (!Number.isInteger(offset) || offset < 0) {
      throw new Error("Fila de moderacao comunitaria com offset invalido.");
    }
    if (offset > COMMUNITY_RUNTIME_LIMITS.MODERATION_QUEUE_OFFSET_MAX) {
      // Beyond the ceiling is truncation, not an empty queue.
      return { items: [], total: null, truncated: true };
    }

    const boundedOffset = offset;
    const boundedPageSize = boundedInteger(
      pageSize,
      1,
      COMMUNITY_RUNTIME_LIMITS.MODERATION_QUEUE_PAGE_SIZE,
    );
    const status = normalizeStatus(filters.status);
    let request = this.db()
      .from("admin_pending_post_reports")
      .select("*", { count: "exact" })
      .order("priority", { ascending: false })
      .order("latest_report_at", { ascending: false })
      // Deterministic tiebreaker: offset pages must not repeat/skip rows
      // that share priority and latest_report_at.
      .order("id", { ascending: true })
      .range(boundedOffset, boundedOffset + boundedPageSize - 1);

    if (status) request = request.eq("status", status);
    request = applyPostPriorityFilter(request, filters.priority);

    const { data, error, count } = await request;
    if (error) throw error;

    const rows = assertPendingPage(data, count, boundedOffset, boundedPageSize, status, (row) =>
      priorityInRange(row.priority, filters.priority, {
        high: (n) => n >= 50,
        medium: (n) => n >= 20 && n < 50,
        low: (n) => n < 20,
      }),
    ) as unknown as PendingPostReportRow[];
    return {
      items: rows.map(mapPendingPost),
      ...pendingPageMeta({
        offset: boundedOffset,
        pageSize: boundedPageSize,
        rowCount: rows.length,
        count,
      }),
    };
  }

  async listPendingComments({
    filters = {},
    offset,
    pageSize,
  }: {
    filters?: ModerationFilters;
    offset: number;
    pageSize: number;
  }): Promise<PendingPage<PendingComment>> {
    if (!Number.isInteger(offset) || offset < 0) {
      throw new Error("Fila de moderacao comunitaria com offset invalido.");
    }
    if (offset > COMMUNITY_RUNTIME_LIMITS.MODERATION_QUEUE_OFFSET_MAX) {
      // Beyond the ceiling is truncation, not an empty queue.
      return { items: [], total: null, truncated: true };
    }

    const boundedOffset = offset;
    const boundedPageSize = boundedInteger(
      pageSize,
      1,
      COMMUNITY_RUNTIME_LIMITS.MODERATION_QUEUE_PAGE_SIZE,
    );
    const status = normalizeStatus(filters.status);
    let request = this.db()
      .from("admin_pending_comment_reports")
      .select("*", { count: "exact" })
      .order("priority", { ascending: false })
      .order("latest_report_at", { ascending: false })
      // Deterministic tiebreaker: offset pages must not repeat/skip rows
      // that share priority and latest_report_at.
      .order("id", { ascending: true })
      .range(boundedOffset, boundedOffset + boundedPageSize - 1);

    if (status) request = request.eq("status", status);
    request = applyCommentPriorityFilter(request, filters.priority);

    const { data, error, count } = await request;
    if (error) throw error;

    const rows = assertPendingPage(data, count, boundedOffset, boundedPageSize, status, (row) =>
      priorityInRange(row.priority, filters.priority, {
        high: (n) => n >= 3,
        medium: (n) => n === 2,
        low: (n) => n <= 1,
      }),
    ) as unknown as PendingCommentReportRow[];
    return {
      items: rows.map(mapPendingComment),
      ...pendingPageMeta({
        offset: boundedOffset,
        pageSize: boundedPageSize,
        rowCount: rows.length,
        count,
      }),
    };
  }

  async reviewContentReports(input: {
    targetType: "post" | "comment";
    targetId: string;
    decision: CommunityContentModerationDecision;
    reason: string;
  }): Promise<CommunityContentReviewResult> {
    const reason = input.reason.trim();
    if (reason.length < 3 || reason.length > 1_000) {
      throw new Error("Informe um motivo entre 3 e 1000 caracteres.");
    }

    const { data, error } = await supabase.rpc(
      "review_community_content_reports",
      {
        p_target_type: input.targetType,
        p_target_id: input.targetId,
        p_decision: input.decision,
        p_reason: reason,
      },
    );

    if (error) throw error;
    return asReviewResult(data, input);
  }
}

export const communityContentModerationService =
  new CommunityContentModerationService();
