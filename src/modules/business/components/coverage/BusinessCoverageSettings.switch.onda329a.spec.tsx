import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const removeBusinessCoverage = vi.fn();
const setBusinessCoverage = vi.fn();
const toastSuccess = vi.fn();
const toastError = vi.fn();
let confirmImpl: () => Promise<boolean> = async () => true;

vi.mock("../../services", () => ({
  businessCoverageService: {
    removeBusinessCoverage: (...args: unknown[]) => removeBusinessCoverage(...args),
    setBusinessCoverage: (...args: unknown[]) => setBusinessCoverage(...args),
  },
}));

vi.mock("../../hooks/useBusinessCoverage", () => ({
  businessCoverageQueryKeys: { all: ["business", "coverage"] },
  useBusinessCoverage: (businessDataId: string) => ({
    coverageAreas: [
      {
        coverage: {
          id: `cov-${businessDataId}`,
          coverage_type: "radius",
          location_id: "loc-1",
          radius_km: 10,
        },
        location_name: `Area ${businessDataId}`,
      },
    ],
    isLoading: false,
    isError: false,
  }),
}));

vi.mock("sonner", () => ({
  toast: {
    success: (...args: unknown[]) => toastSuccess(...args),
    error: (...args: unknown[]) => toastError(...args),
  },
}));

vi.mock("@/shared/hooks/useConfirmActionDialog", () => ({
  useConfirmActionDialog: () => ({
    confirm: () => confirmImpl(),
    ConfirmDialog: () => null,
  }),
}));

vi.mock("@/shared/components/ui/slider", () => ({
  Slider: () => <div data-testid="radius-slider" />,
}));

import { BusinessCoverageSettings } from "./BusinessCoverageSettings";

function renderSettings(businessDataId: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const view = (id: string) => (
    <QueryClientProvider client={queryClient}>
      <BusinessCoverageSettings businessDataId={id} locationId="loc-1" />
    </QueryClientProvider>
  );
  const result = render(view(businessDataId));
  return { ...result, switchTo: (id: string) => result.rerender(view(id)) };
}

describe("BusinessCoverageSettings troca de empresa (onda329a)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    confirmImpl = async () => true;
    removeBusinessCoverage.mockResolvedValue(undefined);
    setBusinessCoverage.mockResolvedValue(undefined);
  });

  it("confirmar remocao apos trocar de empresa nao remove nada", async () => {
    let resolveConfirm!: (value: boolean) => void;
    confirmImpl = () =>
      new Promise<boolean>((resolve) => {
        resolveConfirm = resolve;
      });
    const { switchTo } = renderSettings("a");

    fireEvent.click(screen.getByRole("button", { name: /Remover cobertura de Area a/ }));
    switchTo("b");
    await act(async () => resolveConfirm(true));

    expect(removeBusinessCoverage).not.toHaveBeenCalled();
    expect(toastSuccess).not.toHaveBeenCalled();
  });

  it("salvar em voo da empresa A nao trava nem anuncia na empresa B", async () => {
    let resolveSave!: () => void;
    setBusinessCoverage.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          resolveSave = resolve;
        }),
    );
    const { switchTo } = renderSettings("a");

    fireEvent.click(screen.getByRole("button", { name: /Salvar raio/ }));
    await waitFor(() => expect(setBusinessCoverage).toHaveBeenCalledTimes(1));
    expect(setBusinessCoverage).toHaveBeenCalledWith("a", expect.any(Array));

    switchTo("b");
    expect(screen.getByRole("button", { name: /Salvar raio/ })).not.toBeDisabled();
    expect(
      screen.getByRole("button", { name: /Remover cobertura de Area b/ }),
    ).not.toBeDisabled();

    await act(async () => resolveSave());
    expect(toastSuccess).not.toHaveBeenCalled();
    expect(toastError).not.toHaveBeenCalled();
  });

  it("sem troca, remover confirma na empresa dona e anuncia", async () => {
    renderSettings("a");

    fireEvent.click(screen.getByRole("button", { name: /Remover cobertura de Area a/ }));

    await waitFor(() =>
      expect(removeBusinessCoverage).toHaveBeenCalledWith("a", "cov-a"),
    );
    await waitFor(() => expect(toastSuccess).toHaveBeenCalledTimes(1));
  });
});
