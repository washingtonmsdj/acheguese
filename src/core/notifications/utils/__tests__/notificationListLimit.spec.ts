import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NotificationService } from "../../services/NotificationService";
import { normalizeNotificationListLimit } from "../notificationListLimit";

const limitCalls: unknown[] = [];

function createQueryBuilder() {
  const builder: Record<string, unknown> = {};
  const chain = () => builder;
  builder.select = vi.fn(chain);
  builder.eq = vi.fn(chain);
  builder.is = vi.fn(chain);
  builder.in = vi.fn(chain);
  builder.or = vi.fn(chain);
  builder.order = vi.fn(chain);
  builder.limit = vi.fn((value: unknown) => {
    limitCalls.push(value);
    return builder;
  });
  builder.then = (
    resolve: (value: { data: unknown[]; error: null }) => void,
  ) => resolve({ data: [], error: null });
  return builder;
}

let queryBuilder = createQueryBuilder();

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: vi.fn(() => queryBuilder),
  },
}));

vi.mock("@/core/session/services/SessionService", () => ({
  SessionService: {
    getCurrentUser: vi.fn(async () => ({
      id: "00000000-0000-4000-8000-000000000001",
    })),
  },
}));

vi.mock("@/core/realtime", () => ({
  realtimeService: { subscribe: vi.fn() },
}));

vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

beforeEach(() => {
  limitCalls.length = 0;
  queryBuilder = createQueryBuilder();
});

describe("normalizeNotificationListLimit (onda 10)", () => {
  it.each([
    [undefined, 30],
    [null, 30],
    [Number.NaN, 30],
    [Number.POSITIVE_INFINITY, 30],
    [Number.NEGATIVE_INFINITY, 30],
    ["50", 30],
    [{}, 30],
  ])("falls back to the default for %j", (value, expected) => {
    expect(normalizeNotificationListLimit(value)).toBe(expected);
  });

  it.each([
    [1, 1],
    [30, 30],
    [45, 45],
    [100, 100],
    [101, 100],
    [1000, 100],
    [0, 1],
    [-4, 1],
    [12.9, 12],
    [2.5, 2],
  ])("judges %j to %j", (value, expected) => {
    expect(normalizeNotificationListLimit(value)).toBe(expected);
  });
});

describe("NotificationService.getUserNotifications limit gate (onda 10)", () => {
  it.each([
    ["absent", {}, 30],
    ["NaN", { limit: Number.NaN }, 30],
    ["Infinity", { limit: Number.POSITIVE_INFINITY }, 30],
    ["string", { limit: "50" as unknown as number }, 30],
    ["above the ceiling", { limit: 250 }, 100],
    ["fractional", { limit: 12.9 }, 12],
    ["zero", { limit: 0 }, 1],
    ["valid", { limit: 45 }, 45],
  ])(
    "sends the judged limit (%s) to PostgREST",
    async (_label, filters, expected) => {
      await NotificationService.getUserNotifications(filters);
      expect(limitCalls).toEqual([expected]);
    },
  );
});

describe("fiação do juiz de limite (onda 10)", () => {
  it("NotificationService julga o limite pelo juiz compartilhado", () => {
    const src = readFileSync(
      "src/core/notifications/services/NotificationService.ts",
      "utf8",
    );
    expect(src).toContain("normalizeNotificationListLimit(filters.limit)");
    expect(src).not.toContain("Math.min(Math.max(filters.limit");
  });

  it("useUnifiedNotifications julga o listLimit pelo mesmo juiz", () => {
    const src = readFileSync(
      "src/core/notifications/useUnifiedNotifications.ts",
      "utf8",
    );
    expect(src).toContain(
      "normalizeNotificationListLimit(stableFilters.limit)",
    );
    expect(src).not.toContain("Math.min(Math.max(stableFilters.limit");
  });
});
