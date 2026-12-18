import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { userLocationResolver } from "../services/UserLocationResolver";
import type { Location } from "../types";
import type { ResolvedEntityLocation } from "../types/entityLocation";
import { useLocationContext } from "./useLocationContext";
import { useResolvedUserLocation } from "./useResolvedUserLocation";

vi.mock("../services/UserLocationResolver", () => ({
  userLocationResolver: {
    resolve: vi.fn(),
    resolveFromTerritory: vi.fn(),
    isGoodForProximity: vi.fn(
      (loc: ResolvedEntityLocation) => loc.source === "gps",
    ),
  },
}));

vi.mock("./useLocationContext", () => ({
  useLocationContext: vi.fn(),
}));

const resolveMock = vi.mocked(userLocationResolver.resolve);
const fromTerritoryMock = vi.mocked(userLocationResolver.resolveFromTerritory);

function result(
  overrides: Partial<ResolvedEntityLocation> = {},
): ResolvedEntityLocation {
  return {
    entityType: "user_gps",
    source: "territory_center",
    latitude: -12.97,
    longitude: -38.5,
    accuracy: 5000,
    locationId: null,
    locationName: "Salvador",
    confidence: "low",
    ...overrides,
  };
}

const territoryB = { id: "city-b", name: "Feira de Santana" } as Location;

describe("useResolvedUserLocation (onda 304B)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useLocationContext).mockReturnValue({
      activeTerritory: null,
    } as never);
    fromTerritoryMock.mockImplementation((loc) =>
      loc
        ? result({ locationId: loc.id, locationName: loc.name })
        : result(),
    );
  });

  it("GPS válido segue gps com coords", async () => {
    resolveMock.mockResolvedValue(
      result({ source: "gps", accuracy: 20, locationId: null, locationName: null }),
    );
    const { result: hook } = renderHook(() => useResolvedUserLocation());
    await waitFor(() => expect(hook.current.status).toBe("gps"));
    expect(hook.current.isGps).toBe(true);
    expect(hook.current.coords).toEqual({ latitude: -12.97, longitude: -38.5 });
    expect(hook.current.sourceMessage).toContain("GPS");
  });

  it("posição por IP não é anunciada como região padrão", async () => {
    resolveMock.mockResolvedValue(
      result({ source: "ip_geolocation", locationName: null }),
    );
    const { result: hook } = renderHook(() => useResolvedUserLocation());
    await waitFor(() => expect(hook.current.status).toBe("fallback"));
    expect(hook.current.isGps).toBe(false);
    expect(hook.current.sourceMessage).toContain("IP");
    expect(hook.current.sourceMessage).not.toContain("região padrão");
  });

  it("troca de território atualiza status fallback -> territory e a mensagem", async () => {
    resolveMock.mockResolvedValue(result());
    const { result: hook, rerender } = renderHook(
      ({ territoryLocation }: { territoryLocation?: Location | null }) =>
        useResolvedUserLocation({ territoryLocation }),
      { initialProps: {} as { territoryLocation?: Location | null } },
    );
    await waitFor(() => expect(hook.current.status).toBe("fallback"));

    rerender({ territoryLocation: territoryB });
    await waitFor(() => expect(hook.current.status).toBe("territory"));
    expect(hook.current.location?.locationId).toBe("city-b");
    expect(hook.current.sourceMessage).toContain("Feira de Santana");
  });

  it("troca para território sem centro não mantém status territory falso", async () => {
    resolveMock.mockResolvedValue(
      result({ locationId: "city-b", locationName: "Feira de Santana" }),
    );
    const { result: hook, rerender } = renderHook(
      ({ territoryLocation }: { territoryLocation?: Location | null }) =>
        useResolvedUserLocation({ territoryLocation }),
      {
        initialProps: { territoryLocation: territoryB } as {
          territoryLocation?: Location | null;
        },
      },
    );
    await waitFor(() => expect(hook.current.status).toBe("territory"));

    rerender({ territoryLocation: null });
    await waitFor(() => expect(hook.current.status).toBe("fallback"));
    expect(hook.current.location?.locationId).toBeNull();
    expect(hook.current.sourceMessage).toContain("região padrão");
  });

  it("resolução antiga lenta não apaga GPS da resolução mais recente", async () => {
    let releaseFirst!: (value: ResolvedEntityLocation) => void;
    resolveMock
      .mockImplementationOnce(
        () => new Promise<ResolvedEntityLocation>((r) => { releaseFirst = r; }),
      )
      .mockResolvedValueOnce(
        result({ source: "gps", accuracy: 20, locationName: null }),
      );
    const { result: hook } = renderHook(() =>
      useResolvedUserLocation({ autoResolve: false }),
    );

    let first!: Promise<void>;
    act(() => { first = hook.current.resolve(); });
    await act(async () => { await hook.current.resolve(); });
    expect(hook.current.status).toBe("gps");

    await act(async () => { releaseFirst(result()); await first; });
    expect(hook.current.status).toBe("gps");
    expect(hook.current.isGps).toBe(true);
    expect(hook.current.isLoading).toBe(false);
  });

  it("falha total vira status error honesto, sem rejeitar nem travar em resolving", async () => {
    resolveMock.mockRejectedValue(new Error("boom"));
    fromTerritoryMock.mockImplementation(() => {
      throw new Error("fallback boom");
    });
    const { result: hook } = renderHook(() =>
      useResolvedUserLocation({ autoResolve: false }),
    );
    await act(async () => { await hook.current.resolve(); });
    expect(hook.current.status).toBe("error");
    expect(hook.current.location).toBeNull();
    expect(hook.current.coords).toBeNull();
    expect(hook.current.isLoading).toBe(false);
    expect(hook.current.sourceMessage).not.toBe("");
  });

  it("coordenada inválida nunca é apresentada como posição GPS", async () => {
    resolveMock.mockResolvedValue(
      result({ source: "gps", latitude: Number.NaN, locationName: null }),
    );
    const { result: hook } = renderHook(() => useResolvedUserLocation());
    await waitFor(() => expect(hook.current.status).toBe("error"));
    expect(hook.current.coords).toBeNull();
    expect(hook.current.isGps).toBe(false);
  });

  it("reativar autoResolve resolve de novo em vez de manter posição velha", async () => {
    resolveMock.mockResolvedValue(result());
    const { result: hook, rerender } = renderHook(
      ({ autoResolve }: { autoResolve: boolean }) =>
        useResolvedUserLocation({ autoResolve }),
      { initialProps: { autoResolve: true } },
    );
    await waitFor(() => expect(hook.current.status).toBe("fallback"));
    expect(resolveMock).toHaveBeenCalledTimes(1);

    rerender({ autoResolve: false });
    rerender({ autoResolve: true });
    await waitFor(() => expect(resolveMock).toHaveBeenCalledTimes(2));
  });
});
