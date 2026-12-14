import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  isQuietHoursTime,
  NotificationPreferencesService,
  type NotificationFrequency,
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
  quiet_hours_start: null,
  quiet_hours_end: null,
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

describe("isQuietHoursTime", () => {
  it.each(["22:00", "7:00", "07:00:30", "0:00", "23:59"])(
    "accepts %s",
    (value) => {
      expect(isQuietHoursTime(value)).toBe(true);
    },
  );

  it.each(["24:00", "22:60", "22:00:60", "", "dez horas", "22", 22, null])(
    "rejects %j",
    (value) => {
      expect(isQuietHoursTime(value)).toBe(false);
    },
  );
});

describe("NotificationPreferencesService write gate (onda 9)", () => {
  it("rejects an unknown frequency before the RPC", async () => {
    await expect(
      NotificationPreferencesService.patchFrequency(
        "hourly" as unknown as NotificationFrequency,
      ),
    ).rejects.toThrow("Frequência de notificação inválida");
    expect(rpcMock).not.toHaveBeenCalled();
  });

  it("accepts a declared frequency", async () => {
    await expect(
      NotificationPreferencesService.patchFrequency("daily"),
    ).resolves.toMatchObject({ frequency: "immediate" });
    expect(rpcMock).toHaveBeenCalledTimes(1);
    expect(rpcMock.mock.calls[0][1]).toMatchObject({ p_frequency: "daily" });
  });

  it.each([
    ["24:00", "07:00"],
    ["22:00", "07:60"],
    ["dez horas", "07:00"],
    ["22:00", ""],
  ])("rejects invalid quiet hours time %s/%s before the RPC", async (start, end) => {
    await expect(
      NotificationPreferencesService.patchQuietHours({ start, end }),
    ).rejects.toThrow("Horário de silêncio inválido");
    expect(rpcMock).not.toHaveBeenCalled();
  });

  it.each([
    { days: [] as Array<number | string>, label: "empty" },
    { days: [0], label: "below range" },
    { days: [8], label: "above range" },
    { days: [1.5], label: "fractional" },
    { days: [1, 2, 3, 4, 5, 6, 7, 1], label: "too many" },
    { days: ["seg"], label: "not a number" },
  ])(
    "rejects invalid quiet hours days $days ($label) before the RPC",
    async ({ days }) => {
      await expect(
        NotificationPreferencesService.patchQuietHours({
          start: "22:00",
          end: "07:00",
          days: days as number[],
        }),
      ).rejects.toThrow("Dias do horário de silêncio inválidos");
      expect(rpcMock).not.toHaveBeenCalled();
    },
  );

  it("accepts valid quiet hours with a subset of days", async () => {
    await expect(
      NotificationPreferencesService.patchQuietHours({
        start: "22:00",
        end: "7:00",
        days: [1, 7],
      }),
    ).resolves.toMatchObject({ frequency: "immediate" });
    expect(rpcMock).toHaveBeenCalledTimes(1);
    expect(rpcMock.mock.calls[0][1]).toMatchObject({
      p_quiet_hours_start: "22:00",
      p_quiet_hours_days: [1, 7],
    });
  });

  it("rejects patchAll with invalid days before the RPC", async () => {
    await expect(
      NotificationPreferencesService.patchAll({
        ...VALID_PREFERENCES,
        quiet_hours_days: [],
      }),
    ).rejects.toThrow("Dias do horário de silêncio inválidos");
    expect(rpcMock).not.toHaveBeenCalled();
  });

  it("rejects patchAll with an unknown frequency before the RPC", async () => {
    await expect(
      NotificationPreferencesService.patchAll({
        ...VALID_PREFERENCES,
        frequency: "hourly" as unknown as NotificationFrequency,
      }),
    ).rejects.toThrow("Frequência de notificação inválida");
    expect(rpcMock).not.toHaveBeenCalled();
  });

  it("accepts a valid patchAll", async () => {
    await expect(
      NotificationPreferencesService.patchAll(VALID_PREFERENCES),
    ).resolves.toMatchObject({ frequency: "immediate" });
    expect(rpcMock).toHaveBeenCalledTimes(1);
  });

  it("keeps channel patches flowing through the funnel", async () => {
    await expect(
      NotificationPreferencesService.patchChannels({ push_enabled: false }),
    ).resolves.toMatchObject({ frequency: "immediate" });
    expect(rpcMock).toHaveBeenCalledTimes(1);
    expect(rpcMock.mock.calls[0][1]).toMatchObject({ p_push_enabled: false });
  });
});
