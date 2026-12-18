import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  NotificationPreferencesService,
  type NotificationPreferences,
} from "../NotificationPreferencesService";

const rpcMock = vi.fn();

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    rpc: (...args: unknown[]) => rpcMock(...args),
  },
}));

const VALID_ROW = {
  email_enabled: true,
  push_enabled: true,
  inapp_enabled: true,
  transactional_enabled: true,
  social_enabled: true,
  system_enabled: true,
  marketing_enabled: false,
  frequency: "immediate",
  quiet_hours_start: "22:00:00",
  quiet_hours_end: "07:00:00",
  quiet_hours_days: [1, 2, 3, 4, 5, 6, 7],
};

const VALID_PREFERENCES: NotificationPreferences = {
  email_enabled: true,
  push_enabled: true,
  inapp_enabled: true,
  transactional_enabled: true,
  social_enabled: true,
  system_enabled: true,
  marketing_enabled: false,
  frequency: "immediate",
  quiet_hours_start: "22:00",
  quiet_hours_end: "07:00",
  quiet_hours_days: [1, 2, 3, 4, 5, 6, 7],
};

beforeEach(() => {
  rpcMock.mockReset();
  rpcMock.mockResolvedValue({ data: VALID_ROW, error: null });
});

describe("onda 289B — contrato de preferências no funil único", () => {
  it.each([
    { quiet_hours_start: "22:00", quiet_hours_end: null },
    { quiet_hours_start: null, quiet_hours_end: "07:00" },
  ])(
    "rejects patchAll half quiet-hours pair %j before the RPC",
    async (pair) => {
      await expect(
        NotificationPreferencesService.patchAll({
          ...VALID_PREFERENCES,
          ...pair,
        }),
      ).rejects.toThrow("informe início e fim");
      expect(rpcMock).not.toHaveBeenCalled();
    },
  );

  it("accepts patchAll clearing quiet hours (both null)", async () => {
    await expect(
      NotificationPreferencesService.patchAll({
        ...VALID_PREFERENCES,
        quiet_hours_start: null,
        quiet_hours_end: null,
        quiet_hours_days: null,
      }),
    ).resolves.toMatchObject({ frequency: "immediate" });
    expect(rpcMock).toHaveBeenCalledTimes(1);
  });

  it("rejects duplicated quiet-hours days before the RPC", async () => {
    await expect(
      NotificationPreferencesService.patchAll({
        ...VALID_PREFERENCES,
        quiet_hours_days: [1, 1, 2],
      }),
    ).rejects.toThrow("Dias do horário de silêncio inválidos");
    expect(rpcMock).not.toHaveBeenCalled();
  });

  it("rejects non-boolean channel patch before the RPC", async () => {
    await expect(
      NotificationPreferencesService.patchChannels({
        push_enabled: "sim" as unknown as boolean,
      }),
    ).rejects.toThrow("Preferência de notificação inválida");
    expect(rpcMock).not.toHaveBeenCalled();
  });

  it.each([
    ["null row", null],
    ["array row", [VALID_ROW]],
    ["non-boolean field", { ...VALID_ROW, email_enabled: "true" }],
    ["invalid quiet time", { ...VALID_ROW, quiet_hours_start: "25:00:00" }],
    ["duplicated days", { ...VALID_ROW, quiet_hours_days: [1, 1] }],
    ["missing field", { ...VALID_ROW, marketing_enabled: undefined }],
  ])("get() treats %s as error, never phantom preferences", async (_label, data) => {
    rpcMock.mockResolvedValue({ data, error: null });
    await expect(NotificationPreferencesService.get()).rejects.toThrow(
      /Invalid notification preferences|invariant/,
    );
  });

  it("get() returns the validated row (TIME with seconds, null days)", async () => {
    rpcMock.mockResolvedValue({
      data: { ...VALID_ROW, quiet_hours_days: null },
      error: null,
    });
    await expect(NotificationPreferencesService.get()).resolves.toMatchObject({
      quiet_hours_start: "22:00:00",
      quiet_hours_days: null,
      transactional_enabled: true,
    });
  });

  it("get() keeps a legacy half pair readable so the page can repair it", async () => {
    rpcMock.mockResolvedValue({
      data: { ...VALID_ROW, quiet_hours_end: null },
      error: null,
    });
    await expect(NotificationPreferencesService.get()).resolves.toMatchObject({
      quiet_hours_start: "22:00:00",
      quiet_hours_end: null,
    });
  });
});
