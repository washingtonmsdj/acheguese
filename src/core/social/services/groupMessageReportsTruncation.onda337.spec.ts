import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 337B (comunidade-2): a fila de denúncias do grupo buscava só as
// 50 mais recentes e o painel afirmava "50 no total" + contagem de
// pendentes como se fosse o universo inteiro. Truncamento tem de ser
// avisado: o serviço pede 51, devolve 50 + hasMore exato.

const state = vi.hoisted(() => ({
  rows: [] as Array<Record<string, unknown>>,
  limit: null as number | null,
}));

function makeBuilder() {
  const b: Record<string, unknown> = {};
  for (const m of ["select", "eq", "order"]) b[m] = vi.fn(() => b);
  b.limit = vi.fn((count: number) => {
    state.limit = count;
    return b;
  });
  b.then = (
    res: (v: { data: unknown; error: unknown }) => unknown,
    rej?: (e: unknown) => unknown,
  ) =>
    Promise.resolve({
      data: state.rows.slice(0, state.limit ?? state.rows.length),
      error: null,
    }).then(res, rej);
  return b;
}

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: vi.fn(() => makeBuilder()), rpc: vi.fn() },
}));
vi.mock("@/shared/utils/errorTracking", () => ({ trackError: vi.fn() }));
vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: {
    getRequiredActiveProfile: vi.fn(async () => ({ id: "profile-1" })),
  },
}));

import { SocialGroupInteractionsService } from "./SocialGroupInteractionsService";

function reportRows(count: number) {
  return Array.from({ length: count }, (_, index) => ({
    id: `report-${index}`,
    message_id: `message-${index}`,
    reason: "spam",
    details: null,
    status: "pending",
    moderation_history: [],
    created_at: "2026-12-18T00:00:00.000Z",
    message: null,
  }));
}

describe("onda 337B: denúncias do grupo avisam truncamento", () => {
  beforeEach(() => {
    state.rows = [];
    state.limit = null;
  });

  it("51 denúncias: devolve as 50 mais recentes com hasMore", async () => {
    state.rows = reportRows(51);
    const result =
      await SocialGroupInteractionsService.getGroupMessageReports("group-1");
    expect(state.limit).toBe(51);
    expect(result.items).toHaveLength(50);
    expect(result.items[0].id).toBe("report-0");
    expect(result.hasMore).toBe(true);
  });

  it("exatamente 50: total é 50, sem hasMore inventado", async () => {
    state.rows = reportRows(50);
    const result =
      await SocialGroupInteractionsService.getGroupMessageReports("group-1");
    expect(result.items).toHaveLength(50);
    expect(result.hasMore).toBe(false);
  });

  it("fila vazia continua vazia e sem hasMore", async () => {
    const result =
      await SocialGroupInteractionsService.getGroupMessageReports("group-1");
    expect(result).toEqual({ items: [], hasMore: false });
  });

  it("painel só afirma total quando não há truncamento", () => {
    const panel = readFileSync(
      join(
        process.cwd(),
        "src/core/community-groups/pages/GrupoDetailInfoPanel.tsx",
      ),
      "utf8",
    );
    expect(panel).toContain("hasMore");
    expect(panel).toContain("há mais denúncias além destas");
    expect(panel).toContain("hasMore\n              ?");
  });
});
