import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { locationContextStore } from "@/core/location/stores/LocationContextStore";
import type { Location } from "@/core/location/types";
import type { AdCampaignWithTargets } from "../types";

const getAdForPlacement = vi.fn();

vi.mock("../services", () => ({
  adDeliveryService: {
    getAdForPlacement: (...args: unknown[]) => getAdForPlacement(...args),
  },
}));

import { useAdDelivery } from "./useAdDelivery";

function location(id: string): Location {
  return {
    id,
    parent_id: null,
    type: "city",
    slug: id,
    name: id,
    full_name: id,
    geographic_path: `/br/ba/${id}`,
    status: "active",
    metadata: {},
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
  };
}

function campaignFor(locationId: string | null): AdCampaignWithTargets {
  return {
    id: `campaign-${locationId ?? "generic"}`,
    advertiser_name: "Anunciante",
    title: `Campanha ${locationId ?? "genérica"}`,
    status: "active",
    placement_key: "sidebar_widget",
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
    targets: [],
  };
}

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

describe("useAdDelivery — troca de território ativo (onda 300A)", () => {
  beforeEach(() => {
    getAdForPlacement.mockReset();
    getAdForPlacement.mockImplementation(async () => ({
      campaign: campaignFor(locationContextStore.getActiveLocation()?.id ?? null),
      resolution_source: "city" as const,
    }));
    locationContextStore.setActiveLocation(location("cidade-a"));
  });

  afterEach(() => {
    locationContextStore.clearActiveTerritory();
  });

  it("re-resolve o anúncio quando o território ativo muda, sem remontar", async () => {
    const { result } = renderHook(() => useAdDelivery("sidebar_widget"), {
      wrapper,
    });

    await waitFor(() =>
      expect(result.current.campaign?.id).toBe("campaign-cidade-a"),
    );
    expect(result.current.activeLocationId).toBe("cidade-a");

    act(() => {
      locationContextStore.setActiveLocation(location("cidade-b"));
    });

    // Sem assinatura do store, o hook seguia exibindo a campanha da
    // cidade A (segmentação de outro território) até remontar/expirar.
    await waitFor(() =>
      expect(result.current.campaign?.id).toBe("campaign-cidade-b"),
    );
    expect(result.current.activeLocationId).toBe("cidade-b");
    expect(result.current.hasActiveLocation).toBe(true);
  });

  it("limpar o território re-resolve para o contexto sem localização ativa", async () => {
    const { result } = renderHook(() => useAdDelivery("sidebar_widget"), {
      wrapper,
    });

    await waitFor(() =>
      expect(result.current.campaign?.id).toBe("campaign-cidade-a"),
    );

    act(() => {
      locationContextStore.clearActiveTerritory();
    });

    await waitFor(() =>
      expect(result.current.campaign?.id).toBe("campaign-generic"),
    );
    expect(result.current.activeLocationId).toBeNull();
    expect(result.current.hasActiveLocation).toBe(false);
  });
});
