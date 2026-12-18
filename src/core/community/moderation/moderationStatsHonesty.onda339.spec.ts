import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));

vi.mock("@/integrations/supabase", () => ({
  supabase: { rpc, from: vi.fn() },
}));

import { communityContentModerationService } from "./CommunityContentModerationService";

const validRow = {
  pending_posts: 0,
  pending_comments: 0,
  approved_reports: 0,
  rejected_reports: 0,
  hidden_content: 0,
  removed_content: 0,
};

describe("onda339b — estatísticas de moderação honestas", () => {
  beforeEach(() => rpc.mockReset());

  it("zero legítimo da RPC continua zero", async () => {
    rpc.mockResolvedValue({ data: [validRow], error: null });
    await expect(
      communityContentModerationService.getStats(),
    ).resolves.toEqual({
      pending_reports: { posts: 0, comments: 0, total: 0 },
      resolved_reports: { approved: 0, rejected: 0, total: 0 },
      content_actions: { hidden: 0, removed: 0, total: 0 },
    });
  });

  it("sem linha, null ou contador inválido não vira fila vazia", async () => {
    for (const data of [
      [],
      null,
      [{ ...validRow, pending_posts: null }],
      [{ ...validRow, pending_comments: -1 }],
      [{ ...validRow, hidden_content: Number.NaN }],
    ]) {
      rpc.mockResolvedValue({ data, error: null });
      await expect(
        communityContentModerationService.getStats(),
      ).rejects.toThrow("Contrato invalido das estatisticas de moderacao.");
    }
  });

  it("fila mostra erro+retry e não afirma 0 sem dado", () => {
    const queue = readFileSync(
      "src/core/community/moderation/CommunityContentModerationQueue.tsx",
      "utf8",
    );
    expect(queue).toContain("statsQuery.isError");
    expect(queue).toContain("Não foi possível carregar as estatísticas");
    expect(queue).toContain("statValue(stats?.pending_reports.posts)");
    expect(queue).not.toContain("stats?.pending_reports.posts ?? 0");
  });
});
