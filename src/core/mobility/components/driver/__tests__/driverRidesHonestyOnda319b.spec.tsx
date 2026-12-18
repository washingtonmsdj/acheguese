import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const shell = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));

vi.mock("react-router-dom", () => ({ useNavigate: () => vi.fn() }));
vi.mock("@/core/mobility/hooks/useMotoristaPage", () => ({
  useMotoristaPage: () => shell.current,
}));
vi.mock(
  "@/core/mobility/components/driver/CanonicalDriverRidesList",
  () => ({
    CanonicalDriverRidesList: ({
      rides,
      type,
    }: {
      rides: Array<{ id: string }>;
      type: string;
    }) => (
      <div>
        lista-{type}:{rides.map((ride) => ride.id).join(",")}
      </div>
    ),
  }),
);

import { DriverRidesLayout } from "../DriverRidesLayout";

function provenShell(overrides: Record<string, unknown> = {}) {
  return {
    loading: false,
    error: null,
    currentDriverId: "driver-1",
    availableRides: [],
    activeRides: [],
    completedByMe: [],
    isDriverOnline: true,
    isSuspended: false,
    actionsLoading: false,
    refetch: vi.fn(),
    acceptRide: vi.fn(),
    startRide: vi.fn(),
    startPassengerPickupRoute: vi.fn(),
    confirmPassengerBoarding: vi.fn(),
    handleOpenCompleteDialog: vi.fn(),
    handleOpenCancelDialog: vi.fn(),
    ...overrides,
  };
}

describe("DriverRidesLayout honestidade (onda319b)", () => {
  beforeEach(() => {
    shell.current = provenShell();
  });

  it("carregando nao afirma zero, vazio nem offline", () => {
    shell.current = provenShell({ loading: true, isDriverOnline: false });
    render(<DriverRidesLayout />);
    expect(screen.getByText(/Carregando corridas/)).toBeTruthy();
    expect(screen.queryByText("Nenhuma corrida disponivel no momento.")).toBeNull();
    expect(screen.queryByText("Offline")).toBeNull();
    expect(screen.queryByText("Disponiveis")).toBeNull();
  });

  it("erro de leitura vira indisponivel com retry, sem zero/vazio", () => {
    const refetch = vi.fn();
    shell.current = provenShell({ error: new Error("boom"), refetch });
    render(<DriverRidesLayout />);
    expect(screen.getByText("Corridas indisponíveis")).toBeTruthy();
    expect(screen.queryByText("Nenhuma corrida disponivel no momento.")).toBeNull();
    fireEvent.click(screen.getByText("Tentar novamente"));
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it("sem perfil provado nao afirma vazio (consultas desabilitadas)", () => {
    shell.current = provenShell({ currentDriverId: "   " });
    render(<DriverRidesLayout />);
    expect(screen.getByText("Corridas indisponíveis")).toBeTruthy();
    expect(screen.queryByText("Nenhuma corrida disponivel no momento.")).toBeNull();
  });

  it("lista fora do contrato (nao-array) nao quebra nem vira vazio", () => {
    shell.current = provenShell({ availableRides: { length: 0 } });
    render(<DriverRidesLayout />);
    expect(screen.getByText("Corridas indisponíveis")).toBeTruthy();
  });

  it("modo nao provado nao vira corrida de passageiro aceitavel", () => {
    shell.current = provenShell({
      availableRides: [
        { id: "sem-modo", ride_mode: null, type: "viagem", origin: "A", destination: "B" },
        { id: "sujo", ride_mode: "RIDE", origin: "A", destination: "B" },
        { id: "entrega", ride_mode: "motoboy", origin: "A", destination: "B" },
        {
          id: "provada",
          ride_mode: "ride",
          origin: "Centro",
          destination: "Praia",
          suggested_price: 25,
          passenger: { name: "Ana" },
        },
      ],
      activeRides: [{ id: "ativa-sem-modo", ride_mode: null }],
      completedByMe: [{ id: "hist-sem-modo", ride_mode: null, type: "viagem" }],
    });
    render(<DriverRidesLayout />);
    expect(screen.getByText(/Centro/)).toBeTruthy();
    expect(screen.getAllByText("Aceitar corrida")).toHaveLength(1);
    expect(screen.getByText("lista-accepted:")).toBeTruthy();
    expect(screen.getByText("lista-history:")).toBeTruthy();
  });

  it("vazio provado continua vazio com contadores zerados", () => {
    render(<DriverRidesLayout />);
    expect(screen.getByText("Nenhuma corrida disponivel no momento.")).toBeTruthy();
    expect(screen.getByText("Online")).toBeTruthy();
  });
});
