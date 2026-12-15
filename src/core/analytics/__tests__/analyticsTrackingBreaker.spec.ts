import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { rpc, loggerError, loggerWarn } = vi.hoisted(() => ({
  rpc: vi.fn(),
  loggerError: vi.fn(),
  loggerWarn: vi.fn(),
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: { rpc, from: vi.fn() },
}));

vi.mock("@/shared/utils/logger", () => ({
  logger: { error: loggerError, warn: loggerWarn, info: vi.fn(), debug: vi.fn() },
}));

import { AnalyticsService } from "../AnalyticsService";
import {
  ANALYTICS_TRACKING_FAILURE_COOLDOWN_MS,
  ANALYTICS_TRACKING_FAILURE_THRESHOLD,
  ANALYTICS_TRACKING_MAX_COOLDOWN_MS,
  ANALYTICS_TRACKING_RATE_LIMIT_COOLDOWN_MS,
  ANALYTICS_TRACKING_SUSPENDED_ERROR,
  getAnalyticsTrackingBreakerSnapshot,
  recordAnalyticsTrackingFailure,
  recordAnalyticsTrackingSuccess,
  resetAnalyticsTrackingBreakerForTests,
  tryAcquireAnalyticsTracking,
} from "../analyticsTrackingBreaker";

const T0 = 1_700_000_000_000;

describe("analyticsTrackingBreaker", () => {
  beforeEach(() => resetAnalyticsTrackingBreakerForTests());

  it("rate limit abre na hora pelo cooldown da janela do servidor", () => {
    expect(recordAnalyticsTrackingFailure("analytics_rate_limit_exceeded", T0)).toBe(true);
    expect(tryAcquireAnalyticsTracking(T0 + 1)).toBe(false);
    expect(tryAcquireAnalyticsTracking(T0 + ANALYTICS_TRACKING_RATE_LIMIT_COOLDOWN_MS - 1)).toBe(
      false,
    );
    expect(getAnalyticsTrackingBreakerSnapshot(T0 + 1)).toMatchObject({
      state: "open",
      suppressedEvents: 2,
    });
    // Cooldown vencido: uma sonda passa, a concorrente não.
    const probeAt = T0 + ANALYTICS_TRACKING_RATE_LIMIT_COOLDOWN_MS;
    expect(tryAcquireAnalyticsTracking(probeAt)).toBe(true);
    expect(tryAcquireAnalyticsTracking(probeAt)).toBe(false);
  });

  it("falha isolada não abre; limiar de consecutivas abre", () => {
    for (let i = 1; i < ANALYTICS_TRACKING_FAILURE_THRESHOLD; i += 1) {
      expect(recordAnalyticsTrackingFailure("network down", T0)).toBe(false);
      expect(tryAcquireAnalyticsTracking(T0)).toBe(true);
    }
    expect(recordAnalyticsTrackingFailure("network down", T0)).toBe(true);
    expect(tryAcquireAnalyticsTracking(T0 + 1)).toBe(false);
    expect(
      tryAcquireAnalyticsTracking(T0 + ANALYTICS_TRACKING_FAILURE_COOLDOWN_MS),
    ).toBe(true);
  });

  it("sucesso zera consecutivas e fecha; suprimidos seguem contados", () => {
    recordAnalyticsTrackingFailure("analytics_rate_limit_exceeded", T0);
    expect(tryAcquireAnalyticsTracking(T0 + 1)).toBe(false);
    const probeAt = T0 + ANALYTICS_TRACKING_RATE_LIMIT_COOLDOWN_MS;
    expect(tryAcquireAnalyticsTracking(probeAt)).toBe(true);
    recordAnalyticsTrackingSuccess();
    expect(getAnalyticsTrackingBreakerSnapshot(probeAt)).toMatchObject({
      state: "closed",
      consecutiveFailures: 0,
      suppressedEvents: 1,
      retryAfterMs: 0,
    });
    expect(tryAcquireAnalyticsTracking(probeAt)).toBe(true);
  });

  it("sonda que falha reabre com cooldown dobrado até o teto", () => {
    recordAnalyticsTrackingFailure("analytics_rate_limit_exceeded", T0);
    let now = T0;
    let cooldown = ANALYTICS_TRACKING_RATE_LIMIT_COOLDOWN_MS;
    while (cooldown < ANALYTICS_TRACKING_MAX_COOLDOWN_MS) {
      now += cooldown;
      expect(tryAcquireAnalyticsTracking(now)).toBe(true);
      expect(recordAnalyticsTrackingFailure("analytics_rate_limit_exceeded", now)).toBe(true);
      cooldown = Math.min(cooldown * 2, ANALYTICS_TRACKING_MAX_COOLDOWN_MS);
      expect(getAnalyticsTrackingBreakerSnapshot(now).retryAfterMs).toBe(cooldown);
      expect(tryAcquireAnalyticsTracking(now + cooldown - 1)).toBe(false);
    }
  });
});

describe("AnalyticsService.trackEvent com disjuntor", () => {
  beforeEach(() => {
    resetAnalyticsTrackingBreakerForTests();
    rpc.mockReset();
    loggerError.mockReset();
    loggerWarn.mockReset();
    vi.useFakeTimers();
    vi.setSystemTime(T0);
  });

  afterEach(() => vi.useRealTimers());

  const track = () =>
    AnalyticsService.trackEvent({
      entity_type: "business",
      entity_id: "00000000-0000-4000-8000-000000000001",
      event_type: "page_view",
      session_id: "session_test",
    });

  it("flood pós-rate-limit não vira RPC nem logger.error por chamada", async () => {
    rpc.mockResolvedValue({
      data: null,
      error: { message: "analytics_rate_limit_exceeded" },
    });
    const first = await track();
    expect(first.error).toBe("analytics_rate_limit_exceeded");
    expect(loggerWarn).toHaveBeenCalledTimes(1);
    expect(loggerError).not.toHaveBeenCalled();

    for (let i = 0; i < 50; i += 1) {
      const suppressed = await track();
      expect(suppressed).toEqual({ data: null, error: ANALYTICS_TRACKING_SUSPENDED_ERROR });
    }
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(loggerError).not.toHaveBeenCalled();
    expect(loggerWarn).toHaveBeenCalledTimes(1);
    expect(getAnalyticsTrackingBreakerSnapshot().suppressedEvents).toBe(50);
  });

  it("após o cooldown a sonda passa e sucesso reabre o fluxo", async () => {
    rpc.mockResolvedValueOnce({
      data: null,
      error: { message: "analytics_rate_limit_exceeded" },
    });
    await track();

    vi.setSystemTime(T0 + ANALYTICS_TRACKING_RATE_LIMIT_COOLDOWN_MS);
    rpc.mockResolvedValue({ data: "event-id", error: null });
    await expect(track()).resolves.toEqual({ data: "event-id", error: null });
    await expect(track()).resolves.toEqual({ data: "event-id", error: null });
    expect(rpc).toHaveBeenCalledTimes(3);
    expect(getAnalyticsTrackingBreakerSnapshot().state).toBe("closed");
  });

  it("leituras não são suprimidas pelo disjuntor do ingest", async () => {
    rpc.mockResolvedValueOnce({
      data: null,
      error: { message: "analytics_rate_limit_exceeded" },
    });
    await track();
    rpc.mockResolvedValue({ data: [], error: null });
    const metrics = await AnalyticsService.getMetrics("business", "x");
    expect(metrics.error).toBeNull();
    expect(rpc).toHaveBeenLastCalledWith(
      "get_analytics_metrics",
      expect.objectContaining({ p_entity_type: "business" }),
    );
  });
});
