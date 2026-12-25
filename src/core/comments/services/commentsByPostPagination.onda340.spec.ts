import { beforeEach, describe, expect, it, vi } from "vitest";
import { supabase } from "@/integrations/supabase";
import { getCommentsByPost } from "./comments.queries";

// Onda 340B integrada ao contrato de cursor da main (312B): comentários
// além dos 50 primeiros são alcançáveis página a página via nextCursor
// (loadMore no painel) — nunca truncados em silêncio como total.

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: vi.fn() },
}));

vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: { getActiveProfile: () => Promise.resolve(null) },
}));

vi.mock("@/shared/utils/errorTracking", () => ({ trackError: vi.fn() }));

const mockedFrom = vi.mocked(supabase.from);
const orderCalls: string[] = [];

function row(id: string, minute: number, parentId: string | null = null) {
  return {
    id,
    post_id: "post-1",
    author_profile_id: "profile-1",
    content: `comentário ${id}`,
    parent_id: parentId,
    likes_count: 0,
    created_at: new Date(Date.UTC(2026, 0, 1, 0, minute)).toISOString(),
    updated_at: new Date(Date.UTC(2026, 0, 1, 0, minute)).toISOString(),
    profile: { id: "profile-1", name: "Ana", avatar_url: null, verified: false },
    viewer_likes: [],
  };
}

function mockRows(rows: ReturnType<typeof row>[]) {
  mockedFrom.mockImplementation((() => {
    const chain: Record<string, unknown> = {};
    let start = 0;
    chain.select = vi.fn(() => chain);
    chain.eq = vi.fn(() => chain);
    chain.or = vi.fn((filter: string) => {
      const match = filter.match(/created_at\.gt\.([^,]+)/);
      if (match) {
        const idx = rows.findIndex((r) => r.created_at > match[1]);
        start = idx === -1 ? rows.length : idx;
      }
      return chain;
    });
    chain.order = vi.fn((column: string) => {
      orderCalls.push(column);
      return chain;
    });
    chain.limit = vi.fn((n: number) =>
      Promise.resolve({ data: rows.slice(start, start + n), error: null }),
    );
    return chain;
  }) as never);
}

beforeEach(() => {
  vi.clearAllMocks();
  orderCalls.length = 0;
});

describe("getCommentsByPost — sem truncamento silencioso (onda 340B)", () => {
  it("páginas por cursor alcançam comentário novo e resposta tardia", async () => {
    const rows = Array.from({ length: 120 }, (_, i) =>
      row(`c${String(i).padStart(3, "0")}`, i),
    );
    rows.push(row("reply-late", 200, "c119"));
    mockRows(rows);

    const seen: string[] = [];
    let cursor: string | undefined;
    let lastPage;
    do {
      lastPage = await getCommentsByPost("post-1", { cursor });
      seen.push(...lastPage.comments.map((c) => c.id));
      cursor = lastPage.nextCursor ?? undefined;
    } while (cursor);

    expect(seen).toHaveLength(120);
    expect(new Set(seen).size).toBe(120);
    const newest = lastPage.comments.find((c) => c.id === "c119");
    expect(newest?.replies.map((r) => r.id)).toEqual(["reply-late"]);
    expect(orderCalls).toContain("id");
  });

  it("total múltiplo exato da página termina sem perder nem duplicar", async () => {
    mockRows(Array.from({ length: 100 }, (_, i) => row(`c${i}`, i)));

    const first = await getCommentsByPost("post-1");
    expect(first.comments).toHaveLength(50);
    expect(first.nextCursor).not.toBeNull();
    const second = await getCommentsByPost("post-1", {
      cursor: first.nextCursor ?? undefined,
    });
    expect(second.comments).toHaveLength(50);
    expect(second.nextCursor).toBeNull();
    const ids = [...first.comments, ...second.comments].map((c) => c.id);
    expect(new Set(ids).size).toBe(100);
  });

  it("post sem comentários continua vazio, sem cursor", async () => {
    mockRows([]);

    await expect(getCommentsByPost("post-1")).resolves.toEqual({
      comments: [],
      nextCursor: null,
    });
  });
});
