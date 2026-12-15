import { beforeEach, describe, expect, it, vi } from "vitest";

const { loggerError, loggerInfo, captureException, addBreadcrumb } = vi.hoisted(() => ({
  loggerError: vi.fn(),
  loggerInfo: vi.fn(),
  captureException: vi.fn(),
  addBreadcrumb: vi.fn(),
}));

vi.mock("@/shared/utils/logger", () => ({
  logger: { error: loggerError, info: loggerInfo, warn: vi.fn(), debug: vi.fn() },
}));

vi.mock("@/shared/config/sentryClient", () => ({
  captureSentryException: captureException,
  captureSentryMessage: vi.fn(),
  addSentryBreadcrumb: addBreadcrumb,
}));

import { trackError, trackPerformance } from "./errorTracking";

describe("errorTracking (best-effort, captura única)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("trackError captura uma vez no Sentry e o logger não duplica", () => {
    const error = new Error("boom");
    trackError(error, {
      component: "Feed",
      action: "load",
      severity: "high",
      metadata: { component: "spoofed", severity: "low", extra: 1 },
    });

    expect(captureException).toHaveBeenCalledTimes(1);
    expect(captureException).toHaveBeenCalledWith(
      error,
      expect.objectContaining({ component: "Feed", action: "load", severity: "high", extra: 1 }),
    );
    expect(loggerError).toHaveBeenCalledWith(
      "Error tracked",
      error,
      expect.objectContaining({ component: "Feed", severity: "high" }),
      { skipMonitoring: true },
    );
  });

  it("trackPerformance: metadata não sobrescreve metric/value", () => {
    trackPerformance("load", 42, { metric: "spoofed", value: 0 });

    expect(loggerInfo).toHaveBeenCalledWith(
      "Performance: load",
      expect.objectContaining({ action: "track_performance", metric: "load", value: 42 }),
    );
  });
});
