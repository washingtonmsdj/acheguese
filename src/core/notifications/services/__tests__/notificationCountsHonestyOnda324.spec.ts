import { beforeEach, describe, expect, it, vi } from "vitest";

// ONDA 324B: contadores de notificações não fingem zero. Erro, sessão
// ausente, dono divergente ou count ausente/inválido são erro (badge zero
// falso escondia não lidas); zero só quando o servidor confirma zero.

const state = vi.hoisted(() => ({
  user: { id: "user-1" } as { id: string } | null,
  results: [] as Array<{ count: unknown; error: unknown }>,
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: vi.fn(() => {
      const result = state.results.shift() ?? { count: 0, error: null };
      const b: Record<string, unknown> = {};
      for (const m of ["select", "eq", "is"]) b[m] = vi.fn(() => b);
      b.then = (r: (v: typeof result) => unknown) => Promise.resolve(result).then(r);
      return b;
    }),
    rpc: vi.fn(async () => ({ data: 0, error: null })),
  },
}));
vi.mock("@/core/session/services/SessionService", () => ({
  SessionService: { getCurrentUser: vi.fn(async () => state.user) },
}));
vi.mock("@/core/realtime", () => ({
  realtimeService: { subscribe: vi.fn(() => ({ unsubscribe: vi.fn() })) },
}));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

import { NotificationService } from "../NotificationService";

describe("contadores de notificações honestos (onda 324B)", () => {
  beforeEach(() => {
    state.user = { id: "user-1" };
    state.results = [];
  });

  it("getUnreadCount: zero confirmado pelo servidor é zero", async () => {
    state.results = [{ count: 0, error: null }];
    await expect(NotificationService.getUnreadCount()).resolves.toBe(0);
  });

  it("getUnreadCount: erro não vira badge zero", async () => {
    const boom = new Error("db down");
    state.results = [{ count: null, error: boom }];
    await expect(NotificationService.getUnreadCount()).rejects.toBe(boom);
  });

  it("getUnreadCount: sem sessão não vira badge zero", async () => {
    state.user = null;
    await expect(NotificationService.getUnreadCount()).rejects.toThrow(
      /not authenticated/i,
    );
  });

  it("getUnreadCount: count ausente/inválido lança", async () => {
    state.results = [{ count: null, error: null }];
    await expect(NotificationService.getUnreadCount()).rejects.toThrow(/inválid/i);
    state.results = [{ count: -1, error: null }];
    await expect(NotificationService.getUnreadCount()).rejects.toThrow(/inválid/i);
  });

  it("getStats: dono divergente não recebe zeros da conta ativa", async () => {
    await expect(NotificationService.getStats("user-2")).rejects.toThrow(
      /not authenticated|outra conta/i,
    );
  });

  it("getStats: sem sessão lança em vez de zeros", async () => {
    state.user = null;
    await expect(NotificationService.getStats("user-1")).rejects.toThrow(
      /not authenticated/i,
    );
  });

  it("getStats: count ausente lança; valores válidos passam", async () => {
    state.results = [
      { count: null, error: null },
      { count: 2, error: null },
    ];
    await expect(NotificationService.getStats("user-1")).rejects.toThrow(/inválid/i);
    state.results = [
      { count: 5, error: null },
      { count: 2, error: null },
    ];
    await expect(NotificationService.getStats("user-1")).resolves.toEqual({
      total: 5,
      unread: 2,
    });
  });

  it("getStats: não lidas acima do total é resposta inválida", async () => {
    state.results = [
      { count: 1, error: null },
      { count: 3, error: null },
    ];
    await expect(NotificationService.getStats("user-1")).rejects.toThrow(/inválid/i);
  });
});
