import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 11 (lane mutações): markAsRead/deleteNotification confirmam a linha
// afetada. Sem .select(), RLS filtrando a linha devolve error=null e nada
// muda — sucesso falso. markAsRead tinha exceção "idempotente" na allowlist
// da trava: eq(read,false) com 0 linhas é ambíguo — já lida (idempotente,
// sucesso legítimo) OU inexistente/de outro usuário/apagada (sucesso falso).
// A correção distingue os dois casos com uma sonda de existência.

const state = vi.hoisted(() => ({
  updateResult: { data: [] as unknown, error: null as unknown },
  probeResult: { data: [] as unknown, error: null as unknown },
  builders: [] as Array<{ updated: boolean; selected: boolean }>,
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: vi.fn(() => {
      const flags = { updated: false, selected: false };
      state.builders.push(flags);
      const b: Record<string, unknown> = {};
      for (const m of ["eq", "in", "is", "order", "limit"]) b[m] = vi.fn(() => b);
      b.update = vi.fn(() => {
        flags.updated = true;
        return b;
      });
      b.select = vi.fn(() => {
        flags.selected = true;
        return b;
      });
      b.then = (r: (v: { data: unknown; error: unknown }) => unknown) =>
        Promise.resolve(flags.updated ? state.updateResult : state.probeResult).then(r);
      return b;
    }),
    rpc: vi.fn(async () => ({ data: 0, error: null })),
  },
}));
vi.mock("@/core/session/services/SessionService", () => ({
  SessionService: { getCurrentUser: vi.fn(async () => ({ id: "user-1" })) },
}));
vi.mock("@/core/realtime", () => ({
  realtimeService: { subscribe: vi.fn(() => ({ unsubscribe: vi.fn() })) },
}));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

import { NotificationService } from "../NotificationService";

describe("notificacoes confirmam linha afetada (onda 11)", () => {
  beforeEach(() => {
    state.updateResult = { data: [], error: null };
    state.probeResult = { data: [], error: null };
    state.builders = [];
  });

  it("markAsRead: update confirma a linha via select", async () => {
    state.updateResult = { data: [{ id: "n-1" }], error: null };
    await expect(NotificationService.markAsRead("n-1")).resolves.toBeUndefined();
    expect(state.builders).toHaveLength(1);
    expect(state.builders[0].selected).toBe(true);
  });

  it("markAsRead: 0 linhas com a notificacao existindo = ja lida, sucesso idempotente", async () => {
    state.updateResult = { data: [], error: null };
    state.probeResult = { data: [{ id: "n-1" }], error: null };
    await expect(NotificationService.markAsRead("n-1")).resolves.toBeUndefined();
    expect(state.builders).toHaveLength(2);
  });

  it("markAsRead: 0 linhas e notificacao inexistente nao finge sucesso", async () => {
    state.updateResult = { data: [], error: null };
    state.probeResult = { data: [], error: null };
    await expect(NotificationService.markAsRead("n-404")).rejects.toThrow(
      /não encontrada ou sem permissão/i,
    );
  });

  it("markAsRead: erro do update propaga", async () => {
    const boom = new Error("db down");
    state.updateResult = { data: null, error: boom };
    await expect(NotificationService.markAsRead("n-1")).rejects.toBe(boom);
  });

  it("deleteNotification: sem linha afetada nao finge sucesso", async () => {
    state.updateResult = { data: [], error: null };
    await expect(NotificationService.deleteNotification("n-404")).rejects.toThrow(
      /não encontrada ou sem permissão/i,
    );
  });

  it("deleteNotification: com linha afetada confirma", async () => {
    state.updateResult = { data: [{ id: "n-1" }], error: null };
    await expect(NotificationService.deleteNotification("n-1")).resolves.toBeUndefined();
  });

  // Onda 308B: a sonda e o delete também não calam erro.
  it("markAsRead: erro da sonda de existência propaga", async () => {
    const boom = new Error("probe down");
    state.updateResult = { data: [], error: null };
    state.probeResult = { data: null, error: boom };
    await expect(NotificationService.markAsRead("n-1")).rejects.toBe(boom);
  });

  it("deleteNotification: erro do update propaga", async () => {
    const boom = new Error("db down");
    state.updateResult = { data: null, error: boom };
    await expect(NotificationService.deleteNotification("n-1")).rejects.toBe(boom);
  });
});
