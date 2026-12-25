import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 31 (Comunidade C) — autor do feed descartado na normalização.
// getFeed selecionava author_profile(name, avatar_url, verified), mas
// devolvia a linha crua sem author_name/author_avatar/is_verified_resident:
// o CommunityFeed caía sempre no fallback "Morador" (sem avatar, sem selo,
// busca por autor morta), embora a query já trouxesse os dados. Pior: nem
// selecionava display_name, violando a regra SSOT de Profile.ts
// (display_name ?? name, nunca só name). Correção na fonte: selecionar
// display_name e normalizar os três campos no retorno de getFeed.

const state = vi.hoisted(() => ({
  postsData: [] as Array<Record<string, unknown>>,
  selectArg: "",
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: () => {
      const chain: Record<string, unknown> = {};
      for (const m of ["in", "eq", "not", "or", "lt", "order", "limit"]) {
        chain[m] = () => chain;
      }
      chain.select = (arg: string) => {
        state.selectArg = arg;
        return chain;
      };
      chain.then = (
        resolve: (v: { data: unknown; error: unknown }) => void,
      ) => {
        resolve({ data: state.postsData, error: null });
      };
      return chain;
    },
  },
}));

vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: { getActiveProfile: async () => null },
}));

vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

vi.mock("@/shared/utils/errorTracking", () => ({
  trackError: vi.fn(),
}));

import { getFeed } from "./posts.feed.queries";

function postRow(authorProfile: unknown) {
  return {
    id: "post-1",
    author_profile_id: "profile-1",
    content: "Mutirão no sábado",
    type: "post",
    location_id: "dist-1",
    likes_count: 0,
    comments_count: 0,
    created_at: "2026-12-17T10:00:00.000Z",
    updated_at: "2026-12-17T10:00:00.000Z",
    author_profile: authorProfile,
    location: { id: "dist-1", name: "Centro", type: "district" },
  };
}

beforeEach(() => {
  state.postsData = [];
  state.selectArg = "";
});

describe("getFeed — autor normalizado (display_name ?? name)", () => {
  it("prefere display_name e mapeia avatar + verificado", async () => {
    state.postsData = [
      postRow({
        id: "profile-1",
        name: "Maria Conceição Silva",
        display_name: "Maria do Bairro",
        avatar_url: "https://example.com/maria.png",
        verified: true,
      }),
    ];
    const result = await getFeed({ location_id: "dist-1", district_filter: true });
    expect(result.posts[0]).toMatchObject({
      author_name: "Maria do Bairro",
      author_avatar: "https://example.com/maria.png",
      is_verified_resident: true,
    });
    expect(state.selectArg).toContain("display_name");
  });

  it("display_name nulo/em branco cai para name; avatar em branco vira undefined", async () => {
    state.postsData = [
      postRow({
        id: "profile-1",
        name: "João Pedro",
        display_name: "   ",
        avatar_url: "  ",
        verified: false,
      }),
    ];
    const result = await getFeed({ location_id: "dist-1", district_filter: true });
    expect(result.posts[0]?.author_name).toBe("João Pedro");
    expect(result.posts[0]?.author_avatar).toBeUndefined();
    expect(result.posts[0]?.is_verified_resident).toBe(false);
  });

  it("sem author_profile mantém fallback Morador (controle)", async () => {
    state.postsData = [postRow(null)];
    const result = await getFeed({ location_id: "dist-1", district_filter: true });
    expect(result.posts[0]?.author_name).toBe("Morador");
    expect(result.posts[0]?.author_avatar).toBeUndefined();
    expect(result.posts[0]?.is_verified_resident).toBe(false);
  });
});
