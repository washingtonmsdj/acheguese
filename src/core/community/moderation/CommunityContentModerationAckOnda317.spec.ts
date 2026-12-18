import { beforeEach, describe, expect, it, vi } from "vitest";

type QueryResult = { data: unknown; error: unknown; count?: number | null };

const { rpc, from, results } = vi.hoisted(() => ({
  rpc: vi.fn(),
  from: vi.fn(),
  results: [] as QueryResult[],
}));

vi.mock("@/integrations/supabase", () => ({ supabase: { rpc, from } }));

import { communityContentModerationService } from "./CommunityContentModerationService";

const postRow = {
  id: "post-1",
  content: "denunciado",
  type: "post",
  images: [],
  author_profile_id: "author-1",
  author_name: "Moradora",
  author_avatar: null,
  author_reputation: 1,
  author_previous_reports: 0,
  reports: [{ id: "r1" }],
  reports_count: 1,
  priority: 60,
  created_at: "2026-12-01T10:00:00.000Z",
  status: "pending",
};

function stub(result: QueryResult) {
  results.push(result);
}

describe("onda317a fila de conteudo: ack/leitura provados", () => {
  beforeEach(() => {
    rpc.mockReset();
    from.mockReset();
    results.length = 0;
    from.mockImplementation(() => ({
      select: () => {
        const result = results.shift() ?? { data: [], error: null, count: 0 };
        const query: Record<string, unknown> = {};
        for (const name of ["eq", "gte", "lt", "lte", "in", "order", "range"]) {
          query[name] = () => query;
        }
        query.then = (
          onFulfilled: (v: QueryResult) => unknown,
          onRejected: (e: unknown) => unknown,
        ) => Promise.resolve(result).then(onFulfilled, onRejected);
        return query;
      },
    }));
  });

  it("ack de outro alvo/decisao nao vira sucesso", async () => {
    for (const data of [
      { target_type: "post", target_id: "outro", decision: "remove", affected_reports: 1, already_reviewed: false },
      { target_type: "comment", target_id: "post-1", decision: "remove", affected_reports: 1, already_reviewed: false },
      { target_type: "post", target_id: "post-1", decision: "dismiss", affected_reports: 1, already_reviewed: false },
      { target_type: "post", target_id: "post-1", decision: "remove", affected_reports: "1", already_reviewed: false },
      { target_type: "post", target_id: "post-1", decision: "remove", affected_reports: 0, already_reviewed: false },
      { target_type: "post", target_id: "post-1", decision: "remove", affected_reports: 1, already_reviewed: "false" },
      null,
    ]) {
      rpc.mockResolvedValue({ data, error: null });
      await expect(
        communityContentModerationService.reviewContentReports({
          targetType: "post",
          targetId: "post-1",
          decision: "remove",
          reason: "spam repetido",
        }),
      ).rejects.toThrow();
    }
  });

  it("ja revisado com zero afetadas e ack provado", async () => {
    rpc.mockResolvedValue({
      data: { target_type: "post", target_id: "post-1", decision: "hide", affected_reports: 0, already_reviewed: true },
      error: null,
    });
    await expect(
      communityContentModerationService.reviewContentReports({
        targetType: "post",
        targetId: "post-1",
        decision: "hide",
        reason: "conteudo improprio",
      }),
    ).resolves.toMatchObject({ affectedReports: 0, alreadyReviewed: true });
  });

  it("stats sem linha/contador provado nao afirmam zero", async () => {
    for (const data of [
      null,
      [],
      [{ pending_posts: null, pending_comments: 0, approved_reports: 0, rejected_reports: 0, hidden_content: 0, removed_content: 0 }],
      [{ pending_posts: -1, pending_comments: 0, approved_reports: 0, rejected_reports: 0, hidden_content: 0, removed_content: 0 }],
      [
        { pending_posts: 0, pending_comments: 0, approved_reports: 0, rejected_reports: 0, hidden_content: 0, removed_content: 0 },
        { pending_posts: 0, pending_comments: 0, approved_reports: 0, rejected_reports: 0, hidden_content: 0, removed_content: 0 },
      ],
    ]) {
      rpc.mockResolvedValue({ data, error: null });
      await expect(communityContentModerationService.getStats()).rejects.toThrow(
        "Resposta invalida das estatisticas de moderacao.",
      );
    }
  });

  it("pagina nula/sem total/duplicada/fora do filtro nao e fila limpa", async () => {
    const cases: QueryResult[] = [
      { data: null, error: null, count: 0 },
      { data: [], error: null, count: null },
      { data: [], error: null, count: 5 },
      { data: [postRow, postRow], error: null, count: 2 },
      { data: [{ ...postRow, status: "approved" }], error: null, count: 1 },
      { data: [{ ...postRow, priority: 10 }], error: null, count: 1 },
      { data: [postRow], error: null, count: 0 },
    ];
    for (const result of cases) {
      stub(result);
      await expect(
        communityContentModerationService.listPendingPosts({
          filters: { status: "pending", priority: "high" },
          offset: 0,
          pageSize: 12,
        }),
      ).rejects.toThrow("Resposta invalida da fila de moderacao comunitaria.");
    }
  });

  it("vazio provado e pagina valida passam; alem do teto nao trunca em silencio", async () => {
    stub({ data: [], error: null, count: 0 });
    await expect(
      communityContentModerationService.listPendingPosts({ offset: 0, pageSize: 12 }),
    ).resolves.toEqual({ items: [], nextPage: undefined, total: 0, truncated: false });

    stub({ data: [postRow], error: null, count: 20_000 });
    // Teto sinalizado como truncated (banner na UI), nunca fim silencioso.
    await expect(
      communityContentModerationService.listPendingPosts({ offset: 10_000, pageSize: 12 }),
    ).resolves.toMatchObject({ total: 20_000, truncated: true, nextPage: undefined });
  });
});
