/**
 * Onda 297A — residência: erro de leitura ≠ vazio; troca de conta não
 * mantém residência alheia.
 *
 * Antes: falha em getUserResidencesWithRelations só gerava toast e
 * `residence=null` + `loading=false`, então a UI mostrava "Nenhuma
 * residência cadastrada" com botão de cadastrar (duplicidade). E com a
 * página montada, trocar de conta mantinha a residência anterior
 * exibida/editável até a nova leitura resolver — inclusive resposta em
 * voo da conta antiga resolvendo depois da troca.
 */
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const session = vi.hoisted(() => ({ user: null as { id: string } | null }));
const getResidences = vi.hoisted(() => vi.fn());

vi.mock("@/core/session", () => ({
  useSessionContext: () => ({ user: session.user }),
}));
vi.mock("@/core/residence/services/ResidenceService", () => ({
  residenceService: {
    getUserResidencesWithRelations: getResidences,
    updateResidence: vi.fn(),
    createResidence: vi.fn(),
    requestVerification: vi.fn(),
    enqueueTerritoryResolutionReview: vi.fn(),
  },
}));
vi.mock("@/core/address/services/AddressService", () => ({
  AddressService: class {
    updateAddress = vi.fn();
    createAddress = vi.fn();
  },
}));
vi.mock("@/core/location/helpers/territorialResolver", () => ({
  findSelectableLocalities: vi.fn(async () => []),
}));
vi.mock("@/core/location/services/LocationGeocodingService", () => ({
  locationGeocodingService: { lookupPostalCode: vi.fn(), geocode: vi.fn() },
}));
vi.mock("sonner", () => ({
  toast: { error: vi.fn(), success: vi.fn(), info: vi.fn() },
}));
vi.mock("./useResidenceLocalityResolution", () => ({
  useResidenceLocalityResolution: () => ({
    localities: [],
    loadingLocalities: false,
  }),
}));

import { useResidenceManager } from "./useResidenceManager";

function residenceOf(userId: string) {
  return {
    id: `res-${userId}`,
    user_id: userId,
    address_id: `addr-${userId}`,
    location_id: "loc-1",
    country: "Brasil",
    is_primary: true,
    is_verified: false,
    verification_requested_at: null,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    address: { metadata: {}, street: "Rua A", number: "1" },
    location: { name: "Bairro" },
  };
}

describe("useResidenceManager — erro≠vazio e dono da residência (onda 297A)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    session.user = { id: "user-a" };
  });

  it("falha de leitura expõe loadError (não vazio) e retry recupera", async () => {
    getResidences.mockRejectedValueOnce(new Error("rede"));
    const { result } = renderHook(() => useResidenceManager());

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.residence).toBeNull();
    expect(result.current.loadError).toBe(true);

    getResidences.mockResolvedValueOnce([residenceOf("user-a")]);
    await act(async () => {
      result.current.retryLoad();
    });
    await waitFor(() => expect(result.current.loadError).toBe(false));
    expect(result.current.residence?.id).toBe("res-user-a");
  });

  it("troca de conta limpa a residência anterior e ignora resposta em voo dela", async () => {
    let resolveA!: (value: unknown) => void;
    getResidences.mockImplementationOnce(
      () => new Promise((resolve) => { resolveA = resolve; }),
    );
    const { result, rerender } = renderHook(() => useResidenceManager());

    // Troca para a conta B antes de a leitura de A resolver.
    getResidences.mockResolvedValueOnce([residenceOf("user-b")]);
    session.user = { id: "user-b" };
    rerender();
    await waitFor(() =>
      expect(result.current.residence?.id).toBe("res-user-b"),
    );

    // Resposta tardia de A não pode sobrescrever a de B.
    await act(async () => {
      resolveA([residenceOf("user-a")]);
    });
    expect(result.current.residence?.id).toBe("res-user-b");
    expect(result.current.residence?.user_id).toBe("user-b");
  });

  it("logout limpa residência e encerra loading", async () => {
    getResidences.mockResolvedValueOnce([residenceOf("user-a")]);
    const { result, rerender } = renderHook(() => useResidenceManager());
    await waitFor(() =>
      expect(result.current.residence?.id).toBe("res-user-a"),
    );

    session.user = null;
    rerender();
    await waitFor(() => expect(result.current.residence).toBeNull());
    expect(result.current.loading).toBe(false);
    expect(result.current.loadError).toBe(false);
  });
});
