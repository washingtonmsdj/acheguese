import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const identity = vi.hoisted(() => ({
  current: {} as Record<string, unknown>,
}));
const service = vi.hoisted(() => ({
  listPending: vi.fn(),
  accept: vi.fn(),
}));
const toastMock = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));

vi.mock("@/core/mobility/hooks/useDriverProfileIdentity", () => ({
  useDriverProfileIdentity: () => identity.current,
}));
vi.mock("@/core/mobility/services/FailedDeliveryHandoffService", () => ({
  FailedDeliveryHandoffService: service,
}));
vi.mock("sonner", () => ({ toast: toastMock }));

import { DriverOfferCard } from "./DriverOfferCard";

const offer = (over: Record<string, unknown> = {}) => ({
  rideId: "ride-1",
  requestedAt: new Date().toISOString(),
  expiresAt: new Date(Date.now() + 10 * 60_000).toISOString(),
  origin: "Centro",
  destination: "Pituba",
  originLat: -12.97,
  originLng: -38.5,
  destinationLat: -12.99,
  destinationLng: -38.45,
  locationPrecision: "coarse_2dp",
  packageSize: "pequeno",
  suggestedPrice: 25,
  paymentMethod: "pix",
  ...over,
});

function renderCard() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <DriverOfferCard />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  identity.current = {
    driverProfileId: "driver-1",
    isLoading: false,
    error: null,
    refetch: vi.fn(),
  };
  service.listPending.mockResolvedValue([]);
});

describe("DriverOfferCard honestidade (onda 324B)", () => {
  it("identidade carregando nao afirma vazio", () => {
    identity.current = { ...identity.current, driverProfileId: null, isLoading: true };
    renderCard();
    expect(screen.getByText(/Consultando ofertas direcionadas/)).toBeTruthy();
    expect(screen.queryByText(/aparecerão aqui/)).toBeNull();
  });

  it("erro de identidade e erro, nao vazio", () => {
    identity.current = {
      ...identity.current,
      driverProfileId: null,
      error: new Error("falha"),
    };
    renderCard();
    expect(screen.getByText(/Não foi possível consultar/)).toBeTruthy();
    expect(screen.getByText(/não significa que não haja ofertas/)).toBeTruthy();
  });

  it("sem perfil nao afirma vazio nem consulta ofertas", () => {
    identity.current = { ...identity.current, driverProfileId: null };
    renderCard();
    expect(screen.getByText(/Perfil de motorista não identificado/)).toBeTruthy();
    expect(screen.queryByText(/aparecerão aqui/)).toBeNull();
    expect(service.listPending).not.toHaveBeenCalled();
  });

  it("vazio provado continua vazio", async () => {
    renderCard();
    expect(await screen.findByText(/aparecerão aqui/)).toBeTruthy();
  });

  it("oferta expirada nao e aceitavel", async () => {
    service.listPending.mockResolvedValue([
      offer({ expiresAt: new Date(Date.now() - 60_000).toISOString() }),
    ]);
    renderCard();
    expect(await screen.findByText(/transferência expirada/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Aceitar transferência/ })).toBeNull();
    expect(service.accept).not.toHaveBeenCalled();
  });

  it("preco invalido vira Sem valor, nunca negativo", async () => {
    service.listPending.mockResolvedValue([offer({ suggestedPrice: -10 })]);
    renderCard();
    expect(await screen.findByText("Sem valor")).toBeTruthy();
    expect(screen.queryByText(/-R\$/)).toBeNull();
  });

  it("recibo de outra corrida nao vira sucesso", async () => {
    service.listPending.mockResolvedValue([offer()]);
    service.accept.mockResolvedValue({
      success: true,
      rideId: "ride-outra",
      driverProfileId: "driver-1",
      status: "in_delivery",
    });
    renderCard();
    fireEvent.click(await screen.findByRole("button", { name: /Aceitar transferência/ }));
    await waitFor(() => expect(toastMock.error).toHaveBeenCalled());
    expect(toastMock.success).not.toHaveBeenCalled();
  });

  it("recibo desta corrida e perfil confirma sucesso", async () => {
    service.listPending.mockResolvedValue([offer()]);
    service.accept.mockResolvedValue({
      success: true,
      rideId: "ride-1",
      driverProfileId: "driver-1",
      status: "in_delivery",
    });
    renderCard();
    fireEvent.click(await screen.findByRole("button", { name: /Aceitar transferência/ }));
    await waitFor(() => expect(toastMock.success).toHaveBeenCalled());
    expect(service.accept).toHaveBeenCalledWith("ride-1", "driver-1");
  });
});
