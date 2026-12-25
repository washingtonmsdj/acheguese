import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 312B (mensagens/notificações): as três leituras de lista validavam
// erro/payload nulo (292B), mas não a quem as linhas pertenciam — mesmo
// desenho fechado nos DMs nas ondas 309B/310B/311B. Linha de outra conta
// (resposta corrompida/cache trocado) entrava na caixa ativa: notificação
// alheia (e apagada) na inbox, dispositivo push alheio listado/removível
// e log de e-mail alheio no histórico. Divergência é erro, não dado.

const OWNER = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const ROW_ID = "33333333-3333-4333-8333-333333333333";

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
  SessionService: {
    getCurrentUser: vi.fn(async () => ({
      id: "11111111-1111-4111-8111-111111111111",
    })),
  },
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

const notificationRow = (overrides: Record<string, unknown> = {}) => ({
  id: ROW_ID,
  user_id: OWNER,
  type: "system",
  category: "system",
  title: "Oi",
  message: "Mensagem",
  read: false,
  is_read: false,
  priority: "medium",
  metadata: {},
  created_at: "2026-12-18T00:00:00.000Z",
  deleted_at: null,
  ...overrides,
});

const pushRow = (overrides: Record<string, unknown> = {}) => ({
  id: ROW_ID,
  user_id: OWNER,
  endpoint: "https://push.example.com/abc",
  p256dh: "key",
  auth: "auth",
  user_agent: null,
  device_name: "Chrome",
  is_active: true,
  created_at: "2026-12-18T00:00:00.000Z",
  last_used_at: null,
  ...overrides,
});

const emailRow = (overrides: Record<string, unknown> = {}) => ({
  id: ROW_ID,
  user_id: OWNER,
  email: "dona@example.com",
  subject: "Assunto",
  template: "welcome",
  status: "sent",
  error_message: null,
  created_at: "2026-12-18T00:00:00.000Z",
  ...overrides,
});

describe("amarra de dono nas listas de notificações (onda 312B)", () => {
  beforeEach(() => {
    state.result = { data: [], error: null };
  });

  it("getUserNotifications: linha própria passa; alheia/apagada/sem id lança", async () => {
    state.result = { data: [notificationRow()], error: null };
    await expect(
      NotificationService.getUserNotifications(),
    ).resolves.toHaveLength(1);

    for (const bad of [
      notificationRow({ user_id: OTHER }),
      notificationRow({ user_id: "" }),
      notificationRow({ deleted_at: "2026-12-18T01:00:00.000Z" }),
      notificationRow({ id: "not-a-uuid" }),
    ]) {
      state.result = { data: [notificationRow(), bad], error: null };
      await expect(
        NotificationService.getUserNotifications(),
      ).rejects.toThrow(/resposta inválida/i);
    }
  });

  it("getSubscriptions: dispositivo próprio passa; alheio/inativo/sem endpoint lança", async () => {
    state.result = { data: [pushRow()], error: null };
    await expect(PushService.getSubscriptions(OWNER)).resolves.toHaveLength(1);

    for (const bad of [
      pushRow({ user_id: OTHER }),
      pushRow({ is_active: false }),
      pushRow({ endpoint: "" }),
      pushRow({ id: "not-a-uuid" }),
    ]) {
      state.result = { data: [pushRow(), bad], error: null };
      await expect(PushService.getSubscriptions(OWNER)).rejects.toThrow(
        /resposta inválida/i,
      );
    }
  });

  it("getEmailLogs: log próprio passa; alheio ou sem dono lança", async () => {
    state.result = { data: [emailRow()], error: null };
    await expect(EmailService.getEmailLogs(OWNER)).resolves.toHaveLength(1);

    for (const bad of [
      emailRow({ user_id: OTHER }),
      emailRow({ user_id: null }),
      emailRow({ id: "not-a-uuid" }),
    ]) {
      state.result = { data: [emailRow(), bad], error: null };
      await expect(EmailService.getEmailLogs(OWNER)).rejects.toThrow(
        /resposta inválida/i,
      );
    }
  });

  it("[] legítimo e erro do servidor inalterados nas três leituras", async () => {
    state.result = { data: [], error: null };
    await expect(NotificationService.getUserNotifications()).resolves.toEqual([]);
    await expect(PushService.getSubscriptions(OWNER)).resolves.toEqual([]);
    await expect(EmailService.getEmailLogs(OWNER)).resolves.toEqual([]);

    const boom = new Error("db down");
    state.result = { data: null, error: boom };
    await expect(NotificationService.getUserNotifications()).rejects.toBe(boom);
    await expect(PushService.getSubscriptions(OWNER)).rejects.toBe(boom);
    await expect(EmailService.getEmailLogs(OWNER)).rejects.toBe(boom);
  });
});
