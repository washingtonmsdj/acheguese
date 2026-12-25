import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getPrimaryResidence: vi.fn(),
  getActiveProfile: vi.fn(),
}));

vi.mock("@/core/auth/hooks/useAuth", () => ({
  useAuth: () => ({ user: { id: "user-1" } }),
}));

vi.mock("@/core/residence/services/ResidenceService", () => ({
  residenceService: { getPrimaryResidence: mocks.getPrimaryResidence },
}));

vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: { getActiveProfile: mocks.getActiveProfile },
}));

vi.mock("../repositories/createLocationRepository", () => ({
  createLocationRepository: () => ({ findById: vi.fn(async () => null) }),
}));

import { useUserTerritory } from "./useUserTerritory";

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getActiveProfile.mockResolvedValue(null);
});

describe("useUserTerritory: erro de leitura não é 'sem endereço' (onda 285A)", () => {
  it("falha ao ler a residência expõe error=true com hasHome=false", async () => {
    mocks.getPrimaryResidence.mockRejectedValue(
      new Error("Failed to fetch primary residence"),
    );
    const { result } = renderHook(() => useUserTerritory(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.error).toBe(true);
    expect(result.current.hasHome).toBe(false);
  });

  it("sem residência principal (null) é vazio legítimo: error=false", async () => {
    mocks.getPrimaryResidence.mockResolvedValue(null);
    const { result } = renderHook(() => useUserTerritory(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.error).toBe(false);
    expect(result.current.hasHome).toBe(false);
  });
});
