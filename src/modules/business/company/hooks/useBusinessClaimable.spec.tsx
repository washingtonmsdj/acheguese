import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ isClaimable: vi.fn() }));
vi.mock("@/core/business/services/BusinessClaimService", () => ({ BusinessClaimService: mocks }));

import { useBusinessClaimable } from "./useBusinessClaimable";

function renderClaimable(businessId: string | undefined) {
  const client = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return renderHook(() => useBusinessClaimable(businessId), { wrapper });
}

beforeEach(() => vi.clearAllMocks());

describe("useBusinessClaimable", () => {
  it.each([true, false])("devolve a resposta do banco: %s", async (answer) => {
    mocks.isClaimable.mockResolvedValue(answer);
    const { result } = renderClaimable("biz-1");
    expect(result.current).toEqual({ isClaimable: null, isChecking: true });
    await waitFor(() => expect(result.current).toEqual({ isClaimable: answer, isChecking: false }));
  });

  it("falha na consulta não afirma nada", async () => {
    mocks.isClaimable.mockRejectedValue(new Error("fora do ar"));
    const { result } = renderClaimable("biz-1");
    await waitFor(() => expect(result.current.isChecking).toBe(false));
    expect(result.current.isClaimable).toBeNull();
  });

  it("sem empresa não consulta", () => {
    const { result } = renderClaimable(undefined);
    expect(result.current).toEqual({ isClaimable: null, isChecking: false });
    expect(mocks.isClaimable).not.toHaveBeenCalled();
  });
});
