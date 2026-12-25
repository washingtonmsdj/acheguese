import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const deliveryMocks = vi.hoisted(() => ({
  getAdForPlacement: vi.fn(),
  getActiveLocationId: vi.fn(() => null),
  hasActiveLocation: vi.fn(() => false),
}));

vi.mock("../services", () => ({
  adDeliveryService: deliveryMocks,
}));

import { adDeliveryRefetchIntervalMs, useAdDelivery } from "./useAdDelivery";
import type { AdCampaignWithTargets } from "../types";

function campaignEndingAt(endsAt: string | null): AdCampaignWithTargets {
  return {
    id: "campaign-1",
    advertiser_name: "Padaria Central",
    title: "Pao frances em destaque",
    description: "Fresquinho todos os dias.",
    status: "active",
    review_status: "approved",
    billing_status: "paid",
    placement_key: "sidebar_widget",
    priority: 10,
    starts_at: "2026-12-18T00:00:00.000Z",
    ends_at: endsAt,
    created_at: "2026-12-18T00:00:00.000Z",
    updated_at: "2026-12-18T00:00:00.000Z",
    targets: [],
  };
}

function makeWrapper(queryClient: QueryClient) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  };
}

function makeQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
}

describe("useAdDelivery — fim da janela da campanha (onda 310A)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    deliveryMocks.getActiveLocationId.mockReturnValue(null);
    deliveryMocks.hasActiveLocation.mockReturnValue(false);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("campanha expirada ainda fresca no cache nao e entregue", () => {
    const queryClient = makeQueryClient();
    const expired = campaignEndingAt(new Date(Date.now() - 60_000).toISOString());
    queryClient.setQueryData(["ads", "sidebar_widget", null, null], {
      campaign: expired,
      resolution_source: "generic",
    });
    deliveryMocks.getAdForPlacement.mockResolvedValue({
      campaign: null,
      resolution_source: "none",
    });

    const { result } = renderHook(() => useAdDelivery("sidebar_widget"), {
      wrapper: makeWrapper(queryClient),
    });

    expect(result.current.campaign).toBeNull();
    expect(result.current.resolutionSource).toBe("none");
  });

  it("revalida na fronteira do ends_at e tira a campanha encerrada da tela", async () => {
    vi.useFakeTimers();
    const endsAt = new Date(Date.now() + 5_000).toISOString();
    deliveryMocks.getAdForPlacement
      .mockResolvedValueOnce({
        campaign: campaignEndingAt(endsAt),
        resolution_source: "generic",
      })
      .mockResolvedValue({ campaign: null, resolution_source: "none" });

    const { result } = renderHook(() => useAdDelivery("sidebar_widget"), {
      wrapper: makeWrapper(makeQueryClient()),
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(result.current.campaign?.id).toBe("campaign-1");
    expect(deliveryMocks.getAdForPlacement).toHaveBeenCalledTimes(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(6_000);
    });
    expect(deliveryMocks.getAdForPlacement).toHaveBeenCalledTimes(2);
    expect(result.current.campaign).toBeNull();
    expect(result.current.resolutionSource).toBe("none");
  });

  it("intervalo de revalidacao respeita o fim da janela e o teto de 30 min", () => {
    const now = Date.parse("2026-12-18T12:00:00.000Z");
    // Sem campanha ou sem data final: sem timer proprio.
    expect(adDeliveryRefetchIntervalMs(null, now)).toBe(false);
    expect(adDeliveryRefetchIntervalMs(campaignEndingAt(null), now)).toBe(false);
    // Fim distante: teto igual ao staleTime (30 min), nunca timer gigante.
    expect(
      adDeliveryRefetchIntervalMs(campaignEndingAt("2027-01-18T12:00:00.000Z"), now),
    ).toBe(30 * 60 * 1000);
    // Fim proximo: revalida logo apos a fronteira, nao 30 min depois.
    const soon = adDeliveryRefetchIntervalMs(
      campaignEndingAt("2026-12-18T12:05:00.000Z"),
      now,
    );
    expect(soon).toBeGreaterThan(5 * 60 * 1000);
    expect(soon).toBeLessThan(5 * 60 * 1000 + 1_000);
    // Ja encerrada (cache): revalida ja para buscar a proxima campanha.
    const expired = adDeliveryRefetchIntervalMs(
      campaignEndingAt("2026-12-18T11:59:00.000Z"),
      now,
    );
    expect(expired).toBeGreaterThan(0);
    expect(expired).toBeLessThanOrEqual(1_000);
  });

  it("campanha dentro da janela segue entregue normalmente", async () => {
    const endsAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    deliveryMocks.getAdForPlacement.mockResolvedValue({
      campaign: campaignEndingAt(endsAt),
      resolution_source: "city",
    });

    const { result } = renderHook(() => useAdDelivery("sidebar_widget"), {
      wrapper: makeWrapper(makeQueryClient()),
    });

    await waitFor(() => expect(result.current.campaign?.id).toBe("campaign-1"));
    expect(result.current.resolutionSource).toBe("city");
  });
});
