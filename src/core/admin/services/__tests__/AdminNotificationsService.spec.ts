import { beforeEach, describe, expect, it, vi } from "vitest";
import { adminNotificationsService } from "../AdminNotificationsService";

const brokerMock = vi.fn();

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    rpc: vi.fn(),
    from: vi.fn(),
  },
}));

vi.mock("@/core/infrastructure/edge-functions/edgeFunctionBroker", () => ({
  invokeSupabaseBroker: (...args: unknown[]) => brokerMock(...args),
}));

vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: {
    getAccessibleProfilesByUserIds: vi.fn(async () => []),
  },
}));

vi.mock("@/shared/utils/logger", () => ({
  logger: {
    error: vi.fn(),
    warn: vi.fn(),
    info: vi.fn(),
  },
}));

describe("AdminNotificationsService", () => {
  beforeEach(() => {
    brokerMock.mockReset();
  });

  it("maps channel stats from admin RPC", async () => {
    brokerMock.mockResolvedValueOnce([
        {
          total_push_subscriptions: 12,
          active_push_subscriptions: 10,
          inactive_push_subscriptions: 2,
          users_with_push_subscriptions: 7,
          email_sent_24h: 30,
          email_delivered_24h: 27,
          email_failed_24h: 3,
        },
      ]);

    const result = await adminNotificationsService.getChannelStats();

    expect(result).toEqual({
      totalPushSubscriptions: 12,
      activePushSubscriptions: 10,
      inactivePushSubscriptions: 2,
      usersWithPushSubscriptions: 7,
      emailSent24h: 30,
      emailDelivered24h: 27,
      emailFailed24h: 3,
    });
  });

  it("maps template stats list from admin RPC", async () => {
    brokerMock.mockResolvedValueOnce([
        {
          template: "welcome_email",
          total: 11,
          sent: 11,
          delivered: 9,
          failed: 2,
          opened: 4,
          clicked: 1,
          last_sent_at: "2026-04-21T12:00:00.000Z",
        },
      ]);

    const result = await adminNotificationsService.getTemplateStats(5);

    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      template: "welcome_email",
      total: 11,
      sent: 11,
      delivered: 9,
      failed: 2,
      opened: 4,
      clicked: 1,
      lastSentAt: "2026-04-21T12:00:00.000Z",
    });
  });

  it("maps delivery audit rows and total count", async () => {
    brokerMock.mockResolvedValueOnce([
        {
          id: "a-1",
          user_id: "u-1",
          email: "test@example.com",
          template: "digest",
          subject: "Digest semanal",
          status: "delivered",
          provider_id: "provider-1",
          error_message: null,
          metadata: { tenant: "acheguese" },
          created_at: "2026-04-21T10:00:00.000Z",
          total_count: 42,
        },
      ]);

    const result = await adminNotificationsService.getEmailDeliveryAudit({
      page: 2,
      limit: 10,
    });

    expect(result.total).toBe(42);
    expect(result.page).toBe(2);
    expect(result.totalPages).toBe(5);
    expect(result.data[0]).toMatchObject({
      id: "a-1",
      userId: "u-1",
      email: "test@example.com",
      template: "digest",
      status: "delivered",
      createdAt: "2026-04-21T10:00:00.000Z",
    });
  });

  it("propagates RPC failure instead of returning zeroed fallback", async () => {
    brokerMock.mockRejectedValueOnce(new Error("broker down"));

    await expect(adminNotificationsService.getChannelStats()).rejects.toThrow(
      "broker down",
    );
  });

  it("rejects a null stats payload instead of returning zeros", async () => {
    brokerMock.mockResolvedValueOnce(null);

    await expect(adminNotificationsService.getChannelStats()).rejects.toThrow(
      /payload invalido/,
    );
  });
});
