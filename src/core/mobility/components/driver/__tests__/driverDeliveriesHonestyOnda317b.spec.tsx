import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const shell = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));

vi.mock("react-router-dom", () => ({ useNavigate: () => vi.fn() }));
vi.mock("@/core/mobility/hooks/useMotoristaPage", () => ({
  useMotoristaPage: () => shell.current,
}));
vi.mock("@/core/mobility/components/driver/MotoboyDeliveryActions", () => ({
  MotoboyDeliveryActions: () => <div>acao-entrega</div>,
}));

import { DriverDeliveriesLayout } from "../DriverDeliveriesLayout";

function provenShell(overrides: Record<string, unknown> = {}) {
  return {
    loading: false,
    error: null,
    currentDriverId: "driver-1",
    activeDeliveries: [],
    availableRides: [],
    canAcceptDeliveryOffers: true,
    isDriverOnline: true,
    isSuspended: false,
    actionsLoading: false,
    refetch: vi.fn(),
    acceptRide: vi.fn(),
    handleGoToPickup: vi.fn(),
    handleConfirmPickup: vi.fn(),
    handleStartDelivery: vi.fn(),
    handleConfirmDelivery: vi.fn(),
    handleFailDelivery: vi.fn(),
    ...overrides,
  };
}

describe("DriverDeliveriesLayout honestidade (onda317b)", () => {
  beforeEach(() => {
    shell.current = provenShell();
  });

  it("carregando nao afirma zero, vazio, offline nem nao-habilitado", () => {
    shell.current = provenShell({
      loading: true,
      canAcceptDeliveryOffers: false,
      isDriverOnline: false,
    });
    render(<DriverDeliveriesLayout />);
    expect(screen.getByText("Carregando entregas…")).toBeTruthy();
    expect(screen.queryByText(/Nenhuma entrega/)).toBeNull();
    expect(screen.queryByText(/nao esta habilitado/)).toBeNull();
    expect(screen.queryByText("Offline")).toBeNull();
    expect(screen.queryByText("0")).toBeNull();
  });

  it("erro nao vira vazio e oferece retry que chama refetch", () => {
    const refetch = vi.fn();
    shell.current = provenShell({ error: new Error("boom"), refetch });
    render(<DriverDeliveriesLayout />);
    expect(screen.getByText("Entregas indisponíveis")).toBeTruthy();
    expect(screen.queryByText(/Nenhuma entrega/)).toBeNull();
    expect(screen.queryByText("Aceitar entrega")).toBeNull();
    fireEvent.click(screen.getByText("Tentar novamente"));
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it("sem perfil (consultas desabilitadas) nao afirma vazio", () => {
    shell.current = provenShell({ currentDriverId: "  " });
    render(<DriverDeliveriesLayout />);
    expect(screen.getByText("Entregas indisponíveis")).toBeTruthy();
    expect(screen.queryByText(/Nenhuma entrega/)).toBeNull();
  });

  it("lista fora do contrato nao quebra nem vira vazio provado", () => {
    shell.current = provenShell({ availableRides: "sujo" });
    render(<DriverDeliveriesLayout />);
    expect(screen.getByText("Entregas indisponíveis")).toBeTruthy();
    expect(screen.queryByText(/Nenhuma entrega/)).toBeNull();
  });

  it("vazio provado continua vazio, com contadores zero", () => {
    render(<DriverDeliveriesLayout />);
    expect(screen.getByText("Nenhuma entrega em andamento.")).toBeTruthy();
    expect(
      screen.getByText("Nenhuma entrega disponivel no momento."),
    ).toBeTruthy();
    expect(screen.getAllByText("0")).toHaveLength(2);
    expect(screen.getByText("Online")).toBeTruthy();
  });
});
