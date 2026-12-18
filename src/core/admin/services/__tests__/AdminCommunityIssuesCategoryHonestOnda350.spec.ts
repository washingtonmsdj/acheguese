import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 350A (admin-painel): residual da 349A — o servico admin
// mapeava `category ?? "outro"`, entao issue sem categoria no
// banco (coluna `string | null`) chegava a UI como "Outro"
// inventado, indistinguivel de quem escolheu "outro" de fato.
// Valor fora do contrato tambem era forcado por cast ao union.
// Contrato: categoria ausente segue `null`, valor lido segue
// exato (conhecido ou nao) — quem rotula desconhecido e a UI
// (349A), nunca o mapper inventando categoria.

type Row = Record<string, unknown>;

const store = vi.hoisted(() => ({
  issues: [] as Row[],
}));

class FakeBuilder implements PromiseLike<{
  data: Row[];
  error: null;
  count: number;
}> {
  constructor(private readonly table: string) {}

  select() {
    return this;
  }
  eq() {
    return this;
  }
  in() {
    return this;
  }
  or() {
    return this;
  }
  gt() {
    return this;
  }
  order() {
    return this;
  }
  range() {
    return this;
  }
  limit() {
    return this;
  }

  then<TResult1, TResult2 = never>(
    onfulfilled?:
      | ((value: { data: Row[]; error: null; count: number }) => TResult1 | PromiseLike<TResult1>)
      | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): Promise<TResult1 | TResult2> {
    const data = this.table === "community_issues" ? store.issues : [];
    return Promise.resolve({ data, error: null, count: data.length }).then(
      onfulfilled,
      onrejected,
    );
  }
}

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: (table: string) => new FakeBuilder(table),
    rpc: vi.fn(async () => ({ data: {}, error: null })),
  },
}));

vi.mock("@/shared/utils/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

vi.mock("@/core/community-issues/services/CommunityIssueService", () => ({
  communityIssueService: {
    updateStatus: vi.fn(async () => true),
    updatePriority: vi.fn(async () => true),
    removeIssue: vi.fn(async () => true),
    clearUnderReview: vi.fn(async () => true),
  },
}));

import { adminCommunityIssuesService } from "../AdminCommunityIssuesService";

function issueRow(id: string, category: unknown): Row {
  return {
    id,
    author_profile_id: "profile-author",
    location_id: "loc-1",
    category,
    status: "aberto",
    priority: "media",
    title: "Titulo",
    description: "descricao",
    images: null,
    neighborhood: "Bairro",
    neighborhood_display: "Bairro",
    city: "Salvador",
    address_reference: null,
    support_count: 0,
    report_count: 0,
    under_review: true,
    removed_at: null,
    removal_reason: null,
    resolved_at: null,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
    author_profile: { display_name: "Autor", avatar_url: null },
  };
}

beforeEach(() => {
  store.issues = [];
});

describe("AdminCommunityIssuesService — categoria sem invencao (onda 350)", () => {
  it("categoria nula segue null, nunca vira 'outro'", async () => {
    store.issues = [issueRow("issue-1", null)];

    const { data } = await adminCommunityIssuesService.getAllIssues();

    expect(data).toHaveLength(1);
    expect(data[0].category).toBeNull();
  });

  it("'outro' real e preservado e distinguivel do ausente", async () => {
    store.issues = [issueRow("issue-1", "outro"), issueRow("issue-2", null)];

    const queue = await adminCommunityIssuesService.getIssuesUnderReview();

    expect(queue.map((issue) => issue.category)).toEqual(["outro", null]);
  });

  it("categoria conhecida e fora do contrato seguem exatas, sem cast nem troca", async () => {
    store.issues = [
      issueRow("issue-1", "buraco_via"),
      issueRow("issue-2", "categoria_legada_x"),
      issueRow("issue-3", ""),
    ];

    const top = await adminCommunityIssuesService.getTopSupportedIssues();

    expect(top.map((issue) => issue.category)).toEqual([
      "buraco_via",
      "categoria_legada_x",
      "",
    ]);
  });
});
