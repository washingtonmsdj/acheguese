import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ getServices: vi.fn() }));

vi.mock("@/core/business/services/BusinessService", () => ({
  BusinessService: { getServices: mocks.getServices },
}));
vi.mock("@/shared/utils/logger", () => ({
  logger: { warn: vi.fn(), error: vi.fn() },
}));

import { useBusinessServices } from "../useBusinessServices";

describe("useBusinessServices — colunas reais e erro honesto (onda293a)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("mapeia business_id/is_active reais sem descartar as linhas", async () => {
    mocks.getServices.mockResolvedValue([
      {
        id: "svc-1",
        business_id: "biz-1",
        name: "Corte",
        description: null,
        price: 50,
        duration: 45,
        is_active: true,
        created_at: "2026-12-18T00:00:00Z",
      },
    ]);
    const { result } = renderHook(() => useBusinessServices("biz-1"));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.error).toBeNull();
    expect(result.current.services).toEqual([
      {
        id: "svc-1",
        name: "Corte",
        description: null,
        price: 50,
        duration: "45",
        business_id: "biz-1",
        active: true,
      },
    ]);
  });

  it("erro de leitura expõe error, não vira lista vazia silenciosa", async () => {
    const outage = new Error("Erro ao buscar serviços: PostgREST unavailable");
    mocks.getServices.mockRejectedValue(outage);
    const { result } = renderHook(() => useBusinessServices("biz-1"));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.error).toBe(outage);
    expect(result.current.services).toEqual([]);
  });

  it("sem businessId não consulta e não inventa erro", async () => {
    const { result } = renderHook(() => useBusinessServices(undefined));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(mocks.getServices).not.toHaveBeenCalled();
    expect(result.current.error).toBeNull();
    expect(result.current.services).toEqual([]);
  });
});
