import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { GastronomyDeliveryDestinationPanel } from "../components/GastronomyDeliveryDestinationPanel";
import { useDeliveryDestination } from "../hooks/useDeliveryDestination";

const residenceMock = vi.hoisted(() => ({
  getUserResidencesWithRelations: vi.fn(),
  getCoordinates: vi.fn(() => null),
  getFormattedAddress: vi.fn(() => "Rua A, 10"),
}));

vi.mock("react-router-dom", () => ({
  useNavigate: () => vi.fn(),
  useLocation: () => ({ pathname: "/gastronomia" }),
}));

vi.mock("@/core/residence/services/ResidenceService", () => ({
  residenceService: residenceMock,
}));

vi.mock("@/core/location/services/LocationGeocodingService", () => ({
  locationGeocodingService: {
    reverseGeocode: vi.fn(),
    formatCompactAddress: vi.fn(() => ""),
    geocode: vi.fn(),
  },
}));

vi.mock("@/shared/hooks/useRobustGeolocation", () => ({
  useRobustGeolocation: () => ({
    coords: null,
    loading: false,
    permissionState: "unknown",
    source: null,
    requestLocation: vi.fn(),
  }),
}));

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

function renderDestination() {
  return renderHook(
    () =>
      useDeliveryDestination({
        userId: "user-1",
        resolved: null,
        autoRequestLocation: false,
        allowGpsDestination: false,
      }),
    { wrapper },
  );
}

type SavedResidenceState = {
  isSavedResidenceError?: boolean;
  isSavedResidenceLoading?: boolean;
  refetchSavedResidence?: () => Promise<unknown>;
};

describe("Onda 305A — erro da residência salva não vira 'nenhum endereço salvo'", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    residenceMock.getCoordinates.mockReturnValue(null);
    residenceMock.getFormattedAddress.mockReturnValue("Rua A, 10");
  });

  it("hook expõe erro, não afirma ausência e retry recupera a residência", async () => {
    residenceMock.getUserResidencesWithRelations
      .mockRejectedValueOnce(new Error("rede"))
      .mockResolvedValueOnce([{ is_primary: true }]);
    const { result } = renderDestination();

    await waitFor(() =>
      expect(
        (result.current as SavedResidenceState).isSavedResidenceError,
      ).toBe(true),
    );
    expect(result.current.hasSavedResidence).toBe(false);

    await act(async () => {
      await result.current.handleUseSavedResidence();
    });
    expect(result.current.destinationErrorMessage).toMatch(
      /não foi possível verificar seu endereço salvo/i,
    );
    expect(result.current.destinationErrorMessage).not.toMatch(
      /nenhum endereço residencial salvo/i,
    );

    await act(async () => {
      await (result.current as SavedResidenceState).refetchSavedResidence?.();
    });
    await waitFor(() => expect(result.current.hasSavedResidence).toBe(true));
    expect(
      (result.current as SavedResidenceState).isSavedResidenceError,
    ).toBe(false);
  });

  it("vazio real continua sendo ausência (sem erro)", async () => {
    residenceMock.getUserResidencesWithRelations.mockResolvedValue([]);
    const { result } = renderDestination();

    await waitFor(() =>
      expect(
        (result.current as SavedResidenceState).isSavedResidenceLoading,
      ).toBe(false),
    );
    expect(
      (result.current as SavedResidenceState).isSavedResidenceError,
    ).toBe(false);
    expect(result.current.hasSavedResidence).toBe(false);

    await act(async () => {
      await result.current.handleUseSavedResidence();
    });
    expect(result.current.destinationErrorMessage).toMatch(
      /nenhum endereço residencial salvo/i,
    );
  });

  it("painel em erro mostra aviso + retry em vez de esconder a opção salva", () => {
    const onRetry = vi.fn();
    render(
      <GastronomyDeliveryDestinationPanel
        destinationLabel={null}
        destinationSourceLabel={null}
        isEditing
        addressQuery=""
        isResolvingAddress={false}
        isLocatingUser={false}
        hasSavedAddressOption={false}
        savedAddressLabel={null}
        isAuthenticated
        errorMessage={null}
        onAddressQueryChange={vi.fn()}
        onSubmitAddress={vi.fn()}
        onUseCurrentLocation={vi.fn()}
        onUseSavedAddress={vi.fn()}
        onOpenEditor={vi.fn()}
        onCloseEditor={vi.fn()}
        onGoToLogin={vi.fn()}
        {...({
          isSavedAddressError: true,
          onRetrySavedAddress: onRetry,
        } as Record<string, unknown>)}
      />,
    );

    expect(
      screen.getByText(/não foi possível verificar seu endereço salvo/i),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
