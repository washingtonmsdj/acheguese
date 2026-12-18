import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 292B (mensagens/notificações): payload nulo != lista vazia nas três
// leituras de lista que restavam. A 291B fechou os RPCs de DM
// (`data ?? []` -> erro) e a 290B fechou getStats, mas
// getUserNotifications (`data ?? []`), EmailService.getEmailLogs
// (`data || []`) e PushService.getSubscriptions (`data || []`) ainda
// convertiam resposta nula sem erro em caixa/histórico/dispositivos
// vazios — indistinguível do vazio legítimo (PostgREST devolve []).
// Os consumidores já têm estado de erro (useUnifiedNotifications,
// useEmail/logsError, usePush/subscriptionsError): lançar preserva a
// lista anterior e oferece retry em vez de fingir vazio. Erro != vazio.

const state = vi.hoisted(() => ({
  result: { data: [] as unknown, error: null as unknown },
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: vi.fn(() => {
      const b: Record<string, unknown> = {};
      for (const m of ["select", "eq", "in", "is", "order", "limit", "or"]) {
        b[m] = vi.fn(() => b);
      }
      b.then = (
        resolve: (value: typeof state.result) => unknown,
        reject?: (reason: unknown) => unknown,
      ) => Promise.resolve(state.result).then(resolve, reject);
      return b;
    }),
    rpc: vi.fn(async () => ({ data: 0, error: null })),
    functions: { invoke: vi.fn() },
  },
  readSupabaseFunctionHttpErrorBody: vi.fn(async () => null),
  resolveSupabaseFunctionErrorMessage: vi.fn(async () => null),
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
import { EmailService } from "../EmailService";
import { PushService } from "../PushService";

describe("payload nulo nao e lista vazia (onda 292B)", () => {
  beforeEach(() => {
    state.result = { data: [], error: null };
  });

  it("getUserNotifications: data null sem erro lanca, [] legitimo passa", async () => {
    state.result = { data: null, error: null };
    await expect(NotificationService.getUserNotifications()).rejects.toThrow(
      /resposta inválida/i,
    );
    state.result = { data: [], error: null };
    await expect(NotificationService.getUserNotifications()).resolves.toEqual([]);
  });

  it("getEmailLogs: data null sem erro lanca, [] legitimo passa", async () => {
    state.result = { data: null, error: null };
    await expect(EmailService.getEmailLogs("user-1")).rejects.toThrow(
      /resposta inválida/i,
    );
    state.result = { data: [], error: null };
    await expect(EmailService.getEmailLogs("user-1")).resolves.toEqual([]);
  });

  it("getSubscriptions: data null sem erro lanca, [] legitimo passa", async () => {
    state.result = { data: null, error: null };
    await expect(PushService.getSubscriptions("user-1")).rejects.toThrow(
      /resposta inválida/i,
    );
    state.result = { data: [], error: null };
    await expect(PushService.getSubscriptions("user-1")).resolves.toEqual([]);
  });

  it("erro do servidor continua propagando nas tres leituras", async () => {
    const boom = new Error("db down");
    state.result = { data: null, error: boom };
    await expect(NotificationService.getUserNotifications()).rejects.toBe(boom);
    await expect(EmailService.getEmailLogs("user-1")).rejects.toBe(boom);
    await expect(PushService.getSubscriptions("user-1")).rejects.toBe(boom);
  });
});
