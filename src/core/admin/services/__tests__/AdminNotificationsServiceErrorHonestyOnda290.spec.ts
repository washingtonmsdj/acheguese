import { beforeEach, describe, expect, it, vi } from "vitest";
import { adminNotificationsService } from "../AdminNotificationsService";

// Onda 290A — AdminNotificationsService engolia todos os erros
// (zeros/[]/null via broker nullable), deixando mortos os estados de
// erro+retry do painel; getStats ainda subcontava no teto de 1000 do
// PostgREST. Agora: broker que lanca, payload validado, catch relanca,
// getStats paginado ordenado por id. Vazio legitimo continua vazio.

const brokerMock = vi.fn();
const fromMock = vi.fn();
const profilesMock = vi.fn();

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: (...args: unknown[]) => fromMock(...args),
  },
}));

vi.mock("@/core/infrastructure/edge-functions/edgeFunctionBroker", () => ({
  invokeSupabaseBroker: (...args: unknown[]) => brokerMock(...args),
}));

vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: {
    getAccessibleProfilesByUserIds: (...args: unknown[]) => profilesMock(...args),
  },
}));

vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

type PageResult = { data: unknown; error: unknown; count?: unknown };

/** Query encadeavel minima: select/is/eq/or/order retornam ela mesma. */
function chainable(result: PageResult | (() => PageResult)) {
  const query: Record<string, unknown> = {};
  for (const method of ["select", "is", "eq", "or", "order"]) {
    query[method] = vi.fn(() => query);
  }
  query.range = vi.fn(async () =>
    typeof result === "function" ? result() : result,
  );
  return query;
}

function notificationRow(index: number) {
  return {
    id: `n-${index}`,
    user_id: `u-${index % 3}`,
    type: "system",
    priority: index % 2 === 0 ? "high" : "low",
    read: index % 2 === 0,
    deleted_at: null,
    created_at: new Date().toISOString(),
  };
}

describe("AdminNotificationsService honestidade de erro (onda 290A)", () => {
  beforeEach(() => {
    brokerMock.mockReset();
    fromMock.mockReset();
    profilesMock.mockReset();
    profilesMock.mockResolvedValue([]);
  });

  it.each([
    ["getSettingsStats", () => adminNotificationsService.getSettingsStats()],
    ["getSettingsUserIds", () => adminNotificationsService.getSettingsUserIds(["u-1"])],
    ["getUserSettings", () => adminNotificationsService.getUserSettings("u-1")],
    ["getChannelStats", () => adminNotificationsService.getChannelStats()],
    ["getTemplateStats", () => adminNotificationsService.getTemplateStats()],
    ["getEmailDeliveryAudit", () => adminNotificationsService.getEmailDeliveryAudit()],
  ])("%s relanca falha do broker", async (_name, call) => {
    brokerMock.mockRejectedValueOnce(new Error("broker down"));
    await expect(call()).rejects.toThrow("broker down");
  });

  it.each([
    ["getSettingsStats", () => adminNotificationsService.getSettingsStats(), []],
    ["getSettingsStats", () => adminNotificationsService.getSettingsStats(), [{ email_enabled: 1 }]],
    ["getChannelStats", () => adminNotificationsService.getChannelStats(), [{ total_push_subscriptions: "x" }]],
    ["getSettingsUserIds", () => adminNotificationsService.getSettingsUserIds(["u-1"]), [{ user_id: 7 }]],
    ["getSettingsUserIds", () => adminNotificationsService.getSettingsUserIds(["u-1"]), null],
    ["getUserSettings", () => adminNotificationsService.getUserSettings("u-1"), [{ settings: "x" }]],
    ["getUserSettings", () => adminNotificationsService.getUserSettings("u-1"), [{}]],
    ["getTemplateStats", () => adminNotificationsService.getTemplateStats(), [{ template: "t", total: -1 }]],
    ["getTemplateStats", () => adminNotificationsService.getTemplateStats(), null],
    ["getEmailDeliveryAudit", () => adminNotificationsService.getEmailDeliveryAudit(), [{ email: "a@b.c" }]],
    ["getEmailDeliveryAudit", () => adminNotificationsService.getEmailDeliveryAudit(), [{ id: "a-1" }]],
  ])("%s rejeita payload invalido", async (_name, call, payload) => {
    brokerMock.mockResolvedValueOnce(payload);
    await expect(call()).rejects.toThrow(/payload invalido/);
  });

  it("vazio legitimo continua vazio", async () => {
    brokerMock.mockResolvedValueOnce([]);
    await expect(adminNotificationsService.getTemplateStats()).resolves.toEqual([]);

    brokerMock.mockResolvedValueOnce([]);
    await expect(
      adminNotificationsService.getEmailDeliveryAudit(),
    ).resolves.toMatchObject({ data: [], total: 0 });

    brokerMock.mockResolvedValueOnce([]);
    await expect(adminNotificationsService.getUserSettings("u-1")).resolves.toBeNull();

    brokerMock.mockResolvedValueOnce([{ settings: null }]);
    await expect(adminNotificationsService.getUserSettings("u-1")).resolves.toBeNull();

    await expect(adminNotificationsService.getSettingsUserIds([])).resolves.toEqual(
      new Set(),
    );
    expect(brokerMock).toHaveBeenCalledTimes(4);
  });

  it("getStats pagina alem do teto de 1000 ordenado por id", async () => {
    const firstPage = Array.from({ length: 1000 }, (_, i) => notificationRow(i));
    const secondPage = [notificationRow(1000), notificationRow(1001)];
    const ranges: Array<[number, number]> = [];
    const orders: unknown[] = [];
    let call = 0;
    fromMock.mockImplementation(() => {
      const query = chainable(() => ({
        data: call++ === 0 ? firstPage : secondPage,
        error: null,
      }));
      const originalRange = query.range as ReturnType<typeof vi.fn>;
      query.range = vi.fn((from: number, to: number) => {
        ranges.push([from, to]);
        return originalRange(from, to);
      });
      const originalOrder = query.order as ReturnType<typeof vi.fn>;
      query.order = vi.fn((...args: unknown[]) => {
        orders.push(args);
        return originalOrder(...args);
      });
      return query;
    });

    const stats = await adminNotificationsService.getStats();

    expect(stats.total).toBe(1002);
    expect(stats.read).toBe(501);
    expect(stats.unread).toBe(501);
    expect(stats.highPriority).toBe(501);
    expect(stats.uniqueUsers).toBe(3);
    expect(ranges).toEqual([
      [0, 999],
      [1000, 1999],
    ]);
    expect(orders).toEqual([
      ["id", { ascending: true }],
      ["id", { ascending: true }],
    ]);
  });

  it("getStats relanca erro da segunda pagina em vez de devolver parcial/zeros", async () => {
    const firstPage = Array.from({ length: 1000 }, (_, i) => notificationRow(i));
    let call = 0;
    fromMock.mockImplementation(() =>
      chainable(() =>
        call++ === 0
          ? { data: firstPage, error: null }
          : { data: null, error: new Error("page2 down") },
      ),
    );

    await expect(adminNotificationsService.getStats()).rejects.toThrow("page2 down");
  });

  it("getNotifications relanca erro da query e count ausente", async () => {
    fromMock.mockImplementation(() =>
      chainable({ data: null, error: new Error("query down"), count: null }),
    );
    await expect(adminNotificationsService.getNotifications()).rejects.toThrow(
      "query down",
    );

    fromMock.mockImplementation(() =>
      chainable({ data: [], error: null, count: null }),
    );
    await expect(adminNotificationsService.getNotifications()).rejects.toThrow(
      /payload invalido/,
    );
  });

  it("getNotifications relanca falha ao carregar perfis", async () => {
    fromMock.mockImplementation(() =>
      chainable({
        data: [{ ...notificationRow(1), title: "t", message: "m" }],
        error: null,
        count: 1,
      }),
    );
    profilesMock.mockRejectedValueOnce(new Error("profiles down"));

    await expect(adminNotificationsService.getNotifications()).rejects.toThrow(
      "profiles down",
    );
  });
});
