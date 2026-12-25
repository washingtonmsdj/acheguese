import { beforeEach, describe, expect, it, vi } from "vitest";
import { NotificationPreferencesService } from "../NotificationPreferencesService";

// Onda 313B: a 289B fechou o portão de escrita, mas a leitura
// (get/patch -> toPreferences) confiava no formato da linha: booleano como
// string/ausente, par de silêncio pela metade, dias fora do conjunto e
// payload nulo eram adotados como preferência salva (ou quebravam com
// TypeError), e a página exibia/salvava por cima desse estado falso.

const rpcMock = vi.fn();

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    rpc: (...args: unknown[]) => rpcMock(...args),
  },
}));

const VALID_ROW = {
  email_enabled: true,
  push_enabled: false,
  inapp_enabled: true,
  transactional_enabled: true,
  social_enabled: true,
  system_enabled: false,
  marketing_enabled: false,
  frequency: "daily",
  quiet_hours_start: "22:00:00",
  quiet_hours_end: "07:00:00",
  quiet_hours_days: [1, 2, 3, 4, 5],
};

beforeEach(() => {
  rpcMock.mockReset();
  rpcMock.mockResolvedValue({ data: VALID_ROW, error: null });
});

describe("NotificationPreferencesService read boundary (onda 313B)", () => {
  it("accepts a well-formed row, including cleared quiet hours", async () => {
    await expect(NotificationPreferencesService.get()).resolves.toMatchObject({
      email_enabled: true,
      push_enabled: false,
      frequency: "daily",
      quiet_hours_days: [1, 2, 3, 4, 5],
    });

    rpcMock.mockResolvedValue({
      data: {
        ...VALID_ROW,
        quiet_hours_start: null,
        quiet_hours_end: null,
        quiet_hours_days: null,
      },
      error: null,
    });
    await expect(NotificationPreferencesService.get()).resolves.toMatchObject({
      quiet_hours_start: null,
      quiet_hours_days: null,
    });
  });

  it.each([
    ["payload nulo", null],
    ["payload lista", [VALID_ROW]],
    ["booleano como string", { ...VALID_ROW, email_enabled: "false" }],
    ["booleano ausente", { ...VALID_ROW, push_enabled: undefined }],
    ["transacional desligado", { ...VALID_ROW, transactional_enabled: false }],
    ["frequência desconhecida", { ...VALID_ROW, frequency: "hourly" }],
    [
      "silêncio pela metade",
      { ...VALID_ROW, quiet_hours_start: "22:00:00", quiet_hours_end: null },
    ],
    [
      "horário de silêncio inválido",
      { ...VALID_ROW, quiet_hours_start: "25:00:00" },
    ],
    ["dias duplicados", { ...VALID_ROW, quiet_hours_days: [1, 1, 2] }],
    ["dia fora do conjunto", { ...VALID_ROW, quiet_hours_days: [1, 8] }],
    ["dias vazios", { ...VALID_ROW, quiet_hours_days: [] }],
  ])("rejects %s instead of adopting it as saved preferences", async (_label, data) => {
    rpcMock.mockResolvedValue({ data, error: null });
    await expect(NotificationPreferencesService.get()).rejects.toThrow(
      "Resposta inválida ao carregar preferências de notificação",
    );
  });

  it("rejects a malformed patch acknowledgement (no false saved state)", async () => {
    rpcMock.mockResolvedValue({
      data: { ...VALID_ROW, marketing_enabled: "true" },
      error: null,
    });
    await expect(
      NotificationPreferencesService.patchTopics({ marketing_enabled: true }),
    ).rejects.toThrow(
      "Resposta inválida ao carregar preferências de notificação",
    );
  });

  it("propagates the server error unchanged", async () => {
    const boom = new Error("db down");
    rpcMock.mockResolvedValue({ data: null, error: boom });
    await expect(NotificationPreferencesService.get()).rejects.toBe(boom);
  });
});
