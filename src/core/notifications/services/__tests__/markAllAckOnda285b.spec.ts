import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 285B: o ack numérico do RPC é a prova de quantas notificações
// transicionaram. `data ?? 0` transformava ack ausente em "0 marcadas
// com sucesso" e o hook zerava o badge sem prova. Ack inválido lança
// (erro != vazio); ack válido passa intacto para a reconciliação.

const state = vi.hoisted(() => ({
  rpcResult: { data: 0 as unknown, error: null as unknown },
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    rpc: vi.fn(async () => state.rpcResult),
    from: vi.fn(),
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

describe("markAllAsRead valida o ack do RPC (onda 285B)", () => {
  beforeEach(() => {
    state.rpcResult = { data: 0, error: null };
  });

  it("ack numérico válido passa intacto (inclusive parcial e zero)", async () => {
    state.rpcResult = { data: 3, error: null };
    await expect(NotificationService.markAllAsRead()).resolves.toBe(3);
    state.rpcResult = { data: 0, error: null };
    await expect(NotificationService.markAllAsRead()).resolves.toBe(0);
  });

  it("ack ausente (null) lança em vez de virar 0 com sucesso", async () => {
    state.rpcResult = { data: null, error: null };
    await expect(NotificationService.markAllAsRead()).rejects.toThrow(
      /ack inválido/i,
    );
  });

  it("ack não inteiro/negativo lança", async () => {
    state.rpcResult = { data: 1.5, error: null };
    await expect(NotificationService.markAllAsRead()).rejects.toThrow(
      /ack inválido/i,
    );
    state.rpcResult = { data: -1, error: null };
    await expect(NotificationService.markAllAsRead()).rejects.toThrow(
      /ack inválido/i,
    );
  });

  it("erro do RPC propaga", async () => {
    const boom = new Error("db down");
    state.rpcResult = { data: null, error: boom };
    await expect(NotificationService.markAllAsRead()).rejects.toBe(boom);
  });
});
