import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 282: badge/unread honesto. getUnreadCount devolvia 0 em erro
// (badge some fingindo caixa vazia) e markAllAsRead convertia RPC sem
// contagem em 0, com o hook zerando o unread do mesmo jeito.

const state = vi.hoisted(() => ({
  countResult: { count: 0 as unknown, error: null as unknown },
  rpcResult: { data: 0 as unknown, error: null as unknown },
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: vi.fn(() => {
      const b: Record<string, unknown> = {};
      for (const m of ["eq", "is", "select"]) b[m] = vi.fn(() => b);
      b.then = (r: (v: unknown) => unknown) =>
        Promise.resolve(state.countResult).then(r);
      return b;
    }),
    rpc: vi.fn(async () => state.rpcResult),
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

describe("badge de nao lidas honesto (onda 282)", () => {
  beforeEach(() => {
    state.countResult = { count: 0, error: null };
    state.rpcResult = { data: 0, error: null };
  });

  it("getUnreadCount: contagem real passa", async () => {
    state.countResult = { count: 7, error: null };
    await expect(NotificationService.getUnreadCount()).resolves.toBe(7);
  });

  it("getUnreadCount: erro nao vira 0", async () => {
    const boom = new Error("db down");
    state.countResult = { count: null, error: boom };
    await expect(NotificationService.getUnreadCount()).rejects.toBe(boom);
  });

  it("getUnreadCount: count ausente nao vira 0", async () => {
    state.countResult = { count: null, error: null };
    await expect(NotificationService.getUnreadCount()).rejects.toThrow(
      /inválida/i,
    );
  });

  it("markAllAsRead: contagem real passa, inclusive 0", async () => {
    state.rpcResult = { data: 0, error: null };
    await expect(NotificationService.markAllAsRead()).resolves.toBe(0);
    state.rpcResult = { data: 3, error: null };
    await expect(NotificationService.markAllAsRead()).resolves.toBe(3);
  });

  it("markAllAsRead: RPC sem contagem nao finge sucesso", async () => {
    state.rpcResult = { data: null, error: null };
    await expect(NotificationService.markAllAsRead()).rejects.toThrow(
      /inválida/i,
    );
  });
});
