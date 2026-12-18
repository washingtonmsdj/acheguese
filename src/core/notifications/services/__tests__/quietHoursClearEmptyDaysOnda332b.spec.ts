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

describe("quiet hours cleared with no days selected (onda 332B)", () => {
  it("patchAll clearing both times drops the meaningless empty days instead of failing the save", async () => {
    await expect(
      NotificationPreferencesService.patchAll({
        ...VALID_PREFERENCES,
        quiet_hours_start: null,
        quiet_hours_end: null,
        quiet_hours_days: [],
      }),
    ).resolves.toMatchObject({ frequency: "immediate" });

    expect(rpcMock).toHaveBeenCalledTimes(1);
    const args = rpcMock.mock.calls[0]?.[1] as Record<string, unknown>;
    expect(args.p_quiet_hours_set).toBe(true);
    expect(args.p_quiet_hours_days).toBeUndefined();
  });

  it("patchQuietHours clearing both times drops the empty days too", async () => {
    await expect(
      NotificationPreferencesService.patchQuietHours({
        start: null,
        end: null,
        days: [],
      }),
    ).resolves.toMatchObject({ frequency: "immediate" });

    const args = rpcMock.mock.calls[0]?.[1] as Record<string, unknown>;
    expect(args.p_quiet_hours_days).toBeUndefined();
  });

  it("still rejects empty days while quiet hours are active, before the RPC", async () => {
    await expect(
      NotificationPreferencesService.patchAll({
        ...VALID_PREFERENCES,
        quiet_hours_days: [],
      }),
    ).rejects.toThrow("Dias do horário de silêncio inválidos");
    expect(rpcMock).not.toHaveBeenCalled();
  });

  it("preserves selected days when clearing the times", async () => {
    await NotificationPreferencesService.patchAll({
      ...VALID_PREFERENCES,
      quiet_hours_start: null,
      quiet_hours_end: null,
      quiet_hours_days: [1, 2, 3],
    });

    const args = rpcMock.mock.calls[0]?.[1] as Record<string, unknown>;
    expect(args.p_quiet_hours_days).toEqual([1, 2, 3]);
  });
});
