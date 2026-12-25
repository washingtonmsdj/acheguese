import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 341B (lane mensagens): o realtime de notificações confiava no filtro
// do canal e entregava qualquer linha ao assinante — evento de outra conta
// entrava na caixa ativa, disparava toast com título/mensagem alheios e
// inflava o contador. A 312B amarrou a listagem; o realtime ficou aberto
// (mesma classe da amarra de thread dos DMs nas 310B/311B).

const OWNER_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_ID = "22222222-2222-4222-8222-222222222222";
const NOTIFICATION_ID = "33333333-3333-4333-8333-333333333333";

const state = vi.hoisted(() => ({
  onEvent: null as
    | ((event: { eventType: string; row: unknown }) => void)
    | null,
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: vi.fn(), rpc: vi.fn() },
}));
vi.mock("@/core/session/services/SessionService", () => ({
  SessionService: { getCurrentUser: vi.fn(async () => ({ id: OWNER_ID })) },
}));
vi.mock("@/core/realtime", () => ({
  realtimeService: {
    subscribe: vi.fn(
      (
        _topic: string,
        options: { onEvent: (event: { eventType: string; row: unknown }) => void },
      ) => {
        state.onEvent = options.onEvent;
        return { unsubscribe: vi.fn() };
      },
    ),
  },
}));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

import { NotificationService } from "../NotificationService";

function row(overrides: Record<string, unknown> = {}) {
  return {
    id: NOTIFICATION_ID,
    user_id: OWNER_ID,
    type: "system",
    category: "system",
    title: "Oi",
    message: "Mensagem",
    read: false,
    is_read: false,
    priority: "medium",
    metadata: {},
    action_url: null,
    action_label: null,
    created_at: "2026-12-18T10:00:00.000Z",
    updated_at: "2026-12-18T10:00:00.000Z",
    deleted_at: null,
    read_at: null,
    ...overrides,
  };
}

describe("realtime de notificações amarrado ao dono (onda 341B)", () => {
  beforeEach(() => {
    state.onEvent = null;
  });

  it("entrega INSERT/UPDATE do próprio dono (UUID sem caixa)", () => {
    const callback = vi.fn();
    NotificationService.subscribeToNotifications(OWNER_ID, callback);
    state.onEvent?.({ eventType: "INSERT", row: row() });
    state.onEvent?.({
      eventType: "UPDATE",
      row: row({ user_id: OWNER_ID.toUpperCase(), read: true }),
    });
    expect(callback).toHaveBeenCalledTimes(2);
    expect(callback.mock.calls[0][0].notification.id).toBe(NOTIFICATION_ID);
  });

  it("ignora evento de outra conta em INSERT e UPDATE", () => {
    const callback = vi.fn();
    NotificationService.subscribeToNotifications(OWNER_ID, callback);
    state.onEvent?.({ eventType: "INSERT", row: row({ user_id: OTHER_ID }) });
    state.onEvent?.({ eventType: "UPDATE", row: row({ user_id: OTHER_ID }) });
    expect(callback).not.toHaveBeenCalled();
  });

  it("ignora linha sem dono provado ou com id inválido", () => {
    const callback = vi.fn();
    NotificationService.subscribeToNotifications(OWNER_ID, callback);
    state.onEvent?.({ eventType: "INSERT", row: row({ user_id: null }) });
    state.onEvent?.({ eventType: "INSERT", row: row({ user_id: "" }) });
    state.onEvent?.({ eventType: "INSERT", row: row({ id: "" }) });
    state.onEvent?.({ eventType: "INSERT", row: row({ id: "n-1" }) });
    state.onEvent?.({ eventType: "INSERT", row: null });
    expect(callback).not.toHaveBeenCalled();
  });

  it("assinante sem UUID válido não recebe evento algum", () => {
    const callback = vi.fn();
    NotificationService.subscribeToNotifications("user-1", callback);
    state.onEvent?.({ eventType: "INSERT", row: row({ user_id: "user-1" }) });
    expect(callback).not.toHaveBeenCalled();
  });
});
