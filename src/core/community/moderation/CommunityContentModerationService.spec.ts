import { beforeEach, describe, expect, it, vi } from "vitest";

type QueryResult = {
  data: unknown;
  error: unknown;
  count?: number | null;
};

type RecordedCall = [string, ...unknown[]];

interface FakeQuery extends PromiseLike<QueryResult> {
  calls: RecordedCall[];
}

const { rpc, from, queries } = vi.hoisted(() => {
  const queries: Array<{ table: string; query: FakeQuery }> = [];
  return { rpc: vi.fn(), from: vi.fn(), queries };
});

vi.mock("@/integrations/supabase", () => ({
  supabase: { rpc, from },
}));

import { communityContentModerationService } from "./CommunityContentModerationService";

function makeQuery(result: QueryResult): FakeQuery {
  const calls: RecordedCall[] = [];
  const chain = (name: string) =>
    (...args: unknown[]) => {
      calls.push([name, ...args]);
      return query;
    };
  const query: FakeQuery = {
    calls,
    eq: chain("eq"),
    gte: chain("gte"),
    lt: chain("lt"),
    lte: chain("lte"),
    in: chain("in"),
    order: chain("order"),
    range: chain("range"),
    then: (onFulfilled, onRejected) =>
      Promise.resolve(result).then(onFulfilled, onRejected),
  } as unknown as FakeQuery;
  return query;
}

function stubTable(table: string, result: QueryResult): FakeQuery {
  const query = makeQuery(result);
  queries.push({ table, query });
  return query;
}

const postRow = {
  id: "00000000-0000-4000-8000-000000000201",
  content: null,
  type: null,
  images: ["ok.jpg", 42],
  author_profile_id: "00000000-0000-4000-8000-000000000202",
  author_name: null,
  author_avatar: null,
  author_reputation: null,
  author_previous_reports: null,
  reports: [{ id: "r1" }, { id: "r2" }],
  reports_count: null,
  priority: null,
  created_at: "2026-12-01T10:00:00.000Z",
  status: "pending",
};

const commentRow = {
  id: "00000000-0000-4000-8000-000000000301",
  content: "comentario denunciado",
  author_profile_id: "00000000-0000-4000-8000-000000000302",
  author_name: "Moradora",
  author_avatar: null,
  author_reputation: 3,
  post_id: "00000000-0000-4000-8000-000000000303",
  post_content: null,
  reports: [],
  reports_count: 4,
  priority: 2,
  created_at: "2026-12-01T11:00:00.000Z",
  status: "pending",
};

describe("CommunityContentModerationService", () => {
  beforeEach(() => {
    rpc.mockReset();
    from.mockReset();
    queries.length = 0;
    // Each from() call consumes the oldest stub registered for that table,
    // so sequential calls to the same table can return different pages.
    from.mockImplementation((table: string) => ({
      select: () => {
        const index = queries.findIndex((entry) => entry.table === table);
        if (index === -1) return undefined;
        return queries.splice(index, 1)[0].query;
      },
    }));
  });

  it("maps pending posts with honest fallbacks and applies status/priority filters", async () => {
    const query = stubTable("admin_pending_post_reports", {
      data: [postRow],
      error: null,
      count: 30,
    });

    const page = await communityContentModerationService.listPendingPosts({
      filters: { status: "pending", priority: "high" },
      offset: 0,
      pageSize: 12,
    });

    expect(page.items).toHaveLength(1);
    expect(page.items[0]).toMatchObject({
      content: "",
      type: "post",
      images: ["ok.jpg"],
      author_name: "Usuario",
      author_reputation: 0,
      reports_count: 2,
      priority: 0,
    });
    // nextPage is the next OFFSET (offset + rows returned), not a page index.
    expect(page.nextPage).toBe(1);
    expect(page.total).toBe(30);
    expect(page.truncated).toBe(false);
    // Deterministic order: priority, latest report, then id tiebreaker.
    expect(query.calls.filter(([name]) => name === "order")).toEqual([
      ["order", "priority", { ascending: false }],
      ["order", "latest_report_at", { ascending: false }],
      ["order", "id", { ascending: true }],
    ]);
    expect(query.calls).toContainEqual(["eq", "status", "pending"]);
    expect(query.calls).toContainEqual(["gte", "priority", 50]);
    expect(query.calls).toContainEqual(["range", 0, 11]);
  });

  it("clamps pageSize to the runtime limit and stops paging at the end", async () => {
    const query = stubTable("admin_pending_post_reports", {
      data: [postRow],
      error: null,
      count: 1,
    });

    const page = await communityContentModerationService.listPendingPosts({
      offset: 0,
      pageSize: 500,
    });

    expect(query.calls).toContainEqual(["range", 0, 49]);
    expect(page.nextPage).toBeUndefined();
    expect(page.total).toBe(1);
    expect(page.truncated).toBe(false);
  });

  it("keeps paging with unknown total when count is missing and page is full", async () => {
    stubTable("admin_pending_post_reports", {
      data: [postRow, { ...postRow, id: "00000000-0000-4000-8000-000000000204" }],
      error: null,
      count: null,
    });

    const page = await communityContentModerationService.listPendingPosts({
      offset: 0,
      pageSize: 2,
    });

    // No invented total, and no silent freeze at the first page.
    expect(page.total).toBeNull();
    expect(page.nextPage).toBe(2);
    expect(page.truncated).toBe(false);

    stubTable("admin_pending_comment_reports", {
      data: [commentRow],
      error: null,
      count: null,
    });
    const lastPage =
      await communityContentModerationService.listPendingComments({
        offset: 0,
        pageSize: 12,
      });
    expect(lastPage.total).toBeNull();
    expect(lastPage.nextPage).toBeUndefined();
  });

  it("flags truncation instead of ending silently at the offset ceiling", async () => {
    stubTable("admin_pending_post_reports", {
      data: [postRow],
      error: null,
      count: 20_000,
    });

    const page = await communityContentModerationService.listPendingPosts({
      offset: 10_000,
      pageSize: 12,
    });

    expect(page.total).toBe(20_000);
    expect(page.nextPage).toBeUndefined();
    expect(page.truncated).toBe(true);
  });

  it("reports truncation beyond the offset ceiling without querying", async () => {
    const page = await communityContentModerationService.listPendingPosts({
      offset: 10_001,
      pageSize: 12,
    });

    // Beyond the ceiling is not an empty queue.
    expect(page).toEqual({ items: [], total: null, truncated: true });
    expect(from).not.toHaveBeenCalled();
  });

  it("uses the comment priority scale (high >= 3, medium = 2)", async () => {
    const highQuery = stubTable("admin_pending_comment_reports", {
      data: [commentRow],
      error: null,
      count: 1,
    });

    const page = await communityContentModerationService.listPendingComments({
      filters: { priority: "high" },
      offset: 0,
      pageSize: 12,
    });

    expect(page.items[0]).toMatchObject({
      reports_count: 4,
      post: { content: "" },
      author: { reputation: 3 },
    });
    expect(highQuery.calls).toContainEqual(["gte", "priority", 3]);

    const mediumQuery = stubTable("admin_pending_comment_reports", {
      data: [],
      error: null,
      count: 0,
    });
    await communityContentModerationService.listPendingComments({
      filters: { priority: "medium" },
      offset: 0,
      pageSize: 12,
    });
    expect(mediumQuery.calls).toContainEqual(["eq", "priority", 2]);
  });

  it("rejects review reasons outside 3..1000 chars before the RPC", async () => {
    await expect(
      communityContentModerationService.reviewContentReports({
        targetType: "post",
        targetId: postRow.id,
        decision: "hide",
        reason: "ab",
      }),
    ).rejects.toThrow("motivo entre 3 e 1000 caracteres");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("parses the exact review RPC ack for the requested target and decision", async () => {
    rpc.mockResolvedValue({
      data: {
        target_type: "post",
        target_id: postRow.id,
        decision: "remove",
        affected_reports: 3,
        already_reviewed: false,
      },
      error: null,
    });

    const result = await communityContentModerationService.reviewContentReports(
      {
        targetType: "post",
        targetId: postRow.id,
        decision: "remove",
        reason: "spam repetido",
      },
    );

    expect(rpc).toHaveBeenCalledWith("review_community_content_reports", {
      p_target_type: "post",
      p_target_id: postRow.id,
      p_decision: "remove",
      p_reason: "spam repetido",
    });
    expect(result).toEqual({
      targetType: "post",
      targetId: postRow.id,
      decision: "remove",
      affectedReports: 3,
      alreadyReviewed: false,
    });
  });

  it.each([
    ["outro alvo", { target_id: commentRow.id }],
    ["outro tipo", { target_type: "comment" }],
    ["outra decisao", { decision: "dismiss" }],
    ["contagem como texto", { affected_reports: "3" }],
    ["contagem negativa", { affected_reports: -1 }],
    ["contagem fracionada", { affected_reports: 1.5 }],
    ["already_reviewed como texto", { already_reviewed: "true" }],
  ])(
    "rejects a review ack that is not exact (%s) instead of false success",
    async (_label, patch) => {
      rpc.mockResolvedValue({
        data: {
          target_type: "post",
          target_id: postRow.id,
          decision: "remove",
          affected_reports: 3,
          already_reviewed: false,
          ...patch,
        },
        error: null,
      });

      await expect(
        communityContentModerationService.reviewContentReports({
          targetType: "post",
          targetId: postRow.id,
          decision: "remove",
          reason: "spam repetido",
        }),
      ).rejects.toThrow("Contrato invalido da moderacao comunitaria.");
    },
  );

  it("rejects an invalid review RPC contract", async () => {
    rpc.mockResolvedValue({
      data: {
        target_type: "post",
        target_id: postRow.id,
        decision: "ban",
        affected_reports: 1,
        already_reviewed: false,
      },
      error: null,
    });

    await expect(
      communityContentModerationService.reviewContentReports({
        targetType: "post",
        targetId: postRow.id,
        decision: "hide",
        reason: "conteudo improprio",
      }),
    ).rejects.toThrow("Contrato invalido da moderacao comunitaria.");
  });

  it("aggregates moderation stats and rejects an empty RPC row", async () => {
    rpc.mockResolvedValue({
      data: [
        {
          pending_posts: 2,
          pending_comments: 3,
          approved_reports: 4,
          rejected_reports: 1,
          hidden_content: 5,
          removed_content: 6,
        },
      ],
      error: null,
    });

    await expect(communityContentModerationService.getStats()).resolves.toEqual(
      {
        pending_reports: { posts: 2, comments: 3, total: 5 },
        resolved_reports: { approved: 4, rejected: 1, total: 5 },
        content_actions: { hidden: 5, removed: 6, total: 11 },
      },
    );

    rpc.mockResolvedValue({ data: [], error: null });
    await expect(communityContentModerationService.getStats()).rejects.toThrow(
      "Contrato invalido das estatisticas de moderacao.",
    );
  });
});
