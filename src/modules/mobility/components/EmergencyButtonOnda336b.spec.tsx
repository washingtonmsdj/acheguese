import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createAlert: vi.fn(),
  getCurrentLocation: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
  toastWarning: vi.fn(),
  getCachedLocation: vi.fn(() => null),
  session: { activeProfile: { id: "perfil-1" } as { id: string } | null },
}));

vi.mock("@/core/safety", async () => {
  const policy = await vi.importActual<
    typeof import("@/core/safety/config/sosPolicy")
  >("@/core/safety/config/sosPolicy");
  return {
    ...policy,
    useEmergencyAlerts: () => ({ createAlert: mocks.createAlert }),
  };
});
vi.mock("@/core/session", () => ({
  useSessionContext: () => mocks.session,
}));
vi.mock("sonner", () => ({
  toast: {
    success: mocks.toastSuccess,
    error: mocks.toastError,
    warning: mocks.toastWarning,
  },
}));
vi.mock("@/shared/services/GeolocationService", () => ({
  GeolocationService: {
    getCurrentLocation: mocks.getCurrentLocation,
    getCachedLocation: mocks.getCachedLocation,
  },
}));
vi.mock("@/shared/components/ui/dialog", () => ({
  Dialog: ({ open, children }: any) => (open ? <div>{children}</div> : null),
  DialogContent: ({ children }: any) => <div>{children}</div>,
  DialogDescription: ({ children }: any) => <p>{children}</p>,
  DialogTitle: ({ children }: any) => <h2>{children}</h2>,
}));

import { EmergencyButton } from "./EmergencyButton";

const ride = (over: Record<string, unknown> = {}) =>
  ({
    id: "corrida-1",
    origin: "Origem A",
    destination: "Destino B",
    driver: {
      id: "motorista-1",
      name: "Ana",
      vehicle_plate: "ABC1D23",
      vehicle_model: "Onix",
      is_verified: true,
    },
    ...over,
  }) as any;

async function openAndTrigger() {
  fireEvent.click(screen.getByRole("button", { name: /SOS/ }));
  const buttons = screen.getAllByRole("button", { name: /Acionar emergência/ });
  fireEvent.click(buttons[buttons.length - 1]);
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.session.activeProfile = { id: "perfil-1" };
  mocks.getCurrentLocation.mockResolvedValue({
    coords: { latitude: -12.97, longitude: -38.5, accuracy: 10, timestamp: Date.now() },
    source: "gps",
  });
  mocks.createAlert.mockResolvedValue({ success: true, data: { id: "a1" }, delivery: {
      contactsAttempted: 1,
      contactsNotified: 1,
      contactIds: ["contato-1"],
      successful: 1,
      inProgress: 0,
      reconciliationRequired: 0,
      cancelled: 0,
      failed: 0,
      outcome: "notified",
    } });
});

describe("EmergencyButton onda336b", () => {
  it("dois cliques no mesmo tick disparam um único SOS", async () => {
    let resolveAlert: (v: unknown) => void = () => {};
    mocks.createAlert.mockReturnValue(
      new Promise((r) => {
        resolveAlert = r;
      }),
    );
    render(<EmergencyButton ride={ride()} variant="compact" />);
    fireEvent.click(screen.getByRole("button", { name: /SOS/ }));
    const btn = screen.getAllByRole("button", {
      name: /Acionar emergência/,
    })[0];
    fireEvent.click(btn);
    fireEvent.click(btn);
    await waitFor(() => expect(mocks.createAlert).toHaveBeenCalledTimes(1));
    resolveAlert({ success: true, delivery: {
      contactsAttempted: 1,
      contactsNotified: 1,
      contactIds: ["contato-1"],
      successful: 1,
      inProgress: 0,
      reconciliationRequired: 0,
      cancelled: 0,
      failed: 0,
      outcome: "notified",
    } });
    await waitFor(() => expect(mocks.toastSuccess).toHaveBeenCalledTimes(1));
  });

  it('success:"false" (truthy) não vira sucesso nem fecha o diálogo', async () => {
    mocks.createAlert.mockResolvedValue({ success: "false", error: "falhou" });
    render(<EmergencyButton ride={ride()} variant="compact" />);
    await openAndTrigger();
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalled());
    expect(mocks.toastSuccess).not.toHaveBeenCalled();
    expect(screen.getByText("Emergência")).toBeTruthy();
  });

  it("perfil em branco não envia SOS como autenticado", async () => {
    mocks.session.activeProfile = { id: "   " };
    render(<EmergencyButton ride={ride()} variant="compact" />);
    await openAndTrigger();
    await waitFor(() =>
      expect(mocks.toastError).toHaveBeenCalledWith("Usuário não autenticado"),
    );
    expect(mocks.createAlert).not.toHaveBeenCalled();
  });

  it("trocar de corrida com SOS em voo: resultado tardio não fecha/toasta na nova", async () => {
    let resolveAlert: (v: unknown) => void = () => {};
    mocks.createAlert.mockReturnValue(
      new Promise((r) => {
        resolveAlert = r;
      }),
    );
    const { rerender } = render(
      <EmergencyButton ride={ride()} variant="compact" />,
    );
    await openAndTrigger();
    await waitFor(() => expect(mocks.createAlert).toHaveBeenCalledTimes(1));
    rerender(
      <EmergencyButton ride={ride({ id: "corrida-2" })} variant="compact" />,
    );
    // Diálogo da corrida anterior não vaza para a nova.
    expect(screen.queryByText("Emergência")).toBeNull();
    resolveAlert({ success: true, delivery: {
      contactsAttempted: 1,
      contactsNotified: 1,
      contactIds: ["contato-1"],
      successful: 1,
      inProgress: 0,
      reconciliationRequired: 0,
      cancelled: 0,
      failed: 0,
      outcome: "notified",
    } });
    await waitFor(() => expect(mocks.createAlert).toHaveBeenCalledTimes(1));
    expect(mocks.toastSuccess).not.toHaveBeenCalled();
  });

  it("localização por IP é registrada como aproximada, não como GPS", async () => {
    mocks.getCurrentLocation.mockResolvedValue({
      coords: { latitude: -12.97, longitude: -38.5, accuracy: 5000, timestamp: Date.now() },
      source: "ip",
    });
    render(<EmergencyButton ride={ride()} variant="compact" />);
    await openAndTrigger();
    await waitFor(() => expect(mocks.toastSuccess).toHaveBeenCalled());
    expect(mocks.createAlert.mock.calls[0][0].metadata.locationSource).toBe("ip");
    expect(mocks.toastSuccess.mock.calls[0][1].description).toMatch(/aproximação por IP/);
  });

  it("coordenada fora do contrato vira GPS indisponível, nunca fato", async () => {
    mocks.getCurrentLocation.mockResolvedValue({
      coords: { latitude: Number.NaN, longitude: -38.5, accuracy: -1 },
      source: "gps",
    });
    render(<EmergencyButton ride={ride()} variant="compact" />);
    await openAndTrigger();
    await waitFor(() => expect(mocks.toastSuccess).toHaveBeenCalled());
    expect(mocks.createAlert.mock.calls[0][0].location).toBeNull();
    expect(mocks.toastSuccess.mock.calls[0][1].description).toMatch(/Sem localização disponível/);
  });

  it('is_verified:"false" não exibe Verificado; campos em branco somem do share', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    Object.defineProperty(navigator, "share", {
      value: undefined,
      configurable: true,
    });
    render(
      <EmergencyButton
        ride={ride({
          origin: "   ",
          destination: "Destino B",
          driver: {
            id: " ",
            name: "  ",
            vehicle_plate: " ",
            vehicle_model: " ",
            is_verified: "false",
          },
        })}
        variant="full"
      />,
    );
    expect(screen.queryByText(/Verificado/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Compartilhar dados/ }));
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    expect(writeText.mock.calls[0][0]).toBe(
      "Estou em uma viagem\nPara: Destino B",
    );
  });
});
