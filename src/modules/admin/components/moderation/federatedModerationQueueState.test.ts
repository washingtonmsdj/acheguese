import { describe, expect, it } from "vitest";

import { resolveFederatedModerationQueueState } from "./federatedModerationQueueState";

describe("resolveFederatedModerationQueueState (onda 303A)", () => {
  it("erro sem dado provado nao e vazio", () => {
    expect(
      resolveFederatedModerationQueueState({
        isLoading: false,
        isError: true,
        hasProvenData: false,
        itemCount: 0,
      }),
    ).toBe("error");
  });

  it("erro com dado provado mantem a lista como desatualizada", () => {
    expect(
      resolveFederatedModerationQueueState({
        isLoading: false,
        isError: true,
        hasProvenData: true,
        itemCount: 3,
      }),
    ).toBe("stale");
    expect(
      resolveFederatedModerationQueueState({
        isLoading: false,
        isError: true,
        hasProvenData: true,
        itemCount: 0,
      }),
    ).toBe("stale");
  });

  it("vazio e lista so com leitura provada; loading inicial separado", () => {
    expect(
      resolveFederatedModerationQueueState({
        isLoading: true,
        isError: false,
        hasProvenData: false,
        itemCount: 0,
      }),
    ).toBe("loading");
    expect(
      resolveFederatedModerationQueueState({
        isLoading: false,
        isError: false,
        hasProvenData: true,
        itemCount: 0,
      }),
    ).toBe("empty");
    expect(
      resolveFederatedModerationQueueState({
        isLoading: false,
        isError: false,
        hasProvenData: true,
        itemCount: 2,
      }),
    ).toBe("ready");
  });
});
