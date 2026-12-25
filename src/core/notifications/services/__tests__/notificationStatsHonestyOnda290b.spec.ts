import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 290B (Mensagens/Notificações): getStats era o último método do
// NotificationService a mascarar falha como caixa vazia — sessão ausente ou
// de outra conta devolvia {total:0, unread:0} e count=null virava 0, zerando
// o badge sem o servidor ter dito isso. Irmãos (getUserNotifications,
// markAsRead, deleteNotification) lançam; getUnreadCount/markAllAsRead já
// foram corrigidos na 282/285B. Erro != vazio.

const state = vi.hoisted(() => ({
  currentUser: { id: "user-1" } as { id: string } | null,
  // Resultados na ordem de criação dos builders: [total, unread]
  queue: [] as Array<{ count: unknown; error: unknown }>,
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: vi.fn(() => {
      const result = state.queue.shift() ?? { count: 0, error: null };
      const b: Record<string, unknown> = {};
      for (const m of ["select", "eq", "is", "order", "limit", "in"])
        b[m] = vi.fn(() => b);
      b.then = (r: (v: { count: unknown; error: unknown }) => unknown) =>
        Promise.resolve(result).then(r);
      return b;
    }),
    rpc: vi.fn(async () => ({ data: 0, error: null })),
  },
}));
vi.mock("@/core/session/services/SessionService", () => ({
  SessionService: { getCurrentUser: vi.fn(async () => state.currentUser) },
}));
vi.mock("@/core/realtime", () => ({
  realtimeService: { subscribe: vi.fn(() => ({ unsubscribe: vi.fn() })) },
}));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

import { NotificationService } from "../NotificationService";

describe("getStats nao mascara falha como caixa vazia (onda 290b)", () => {
  beforeEach(() => {
    state.currentUser = { id: "user-1" };
    state.queue = [];
  });

  it("sem sessao rejeita em vez de devolver 0/0", async () => {
    state.currentUser = null;
    await expect(NotificationService.getStats("user-1")).rejects.toThrow(
      /not authenticated/i,
    );
  });

  it("sessao de outra conta rejeita em vez de devolver 0/0", async () => {
    state.currentUser = { id: "user-2" };
    await expect(NotificationService.getStats("user-1")).rejects.toThrow(
      /not authenticated/i,
    );
  });

  it("count null nao vira zero", async () => {
    state.queue = [
      { count: null, error: null },
      { count: 3, error: null },
    ];
    await expect(NotificationService.getStats("user-1")).rejects.toThrow(
      /resposta inválida/i,
    );
  });

  it("erro de contagem propaga", async () => {
    const boom = new Error("db down");
    state.queue = [
      { count: 5, error: null },
      { count: null, error: boom },
    ];
    await expect(NotificationService.getStats("user-1")).rejects.toBe(boom);
  });

  it("contagens validas retornam como vieram, inclusive zero real", async () => {
    state.queue = [
      { count: 0, error: null },
      { count: 0, error: null },
    ];
    await expect(NotificationService.getStats("user-1")).resolves.toEqual({
      total: 0,
      unread: 0,
    });
  });
});
