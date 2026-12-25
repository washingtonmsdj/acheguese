import { act, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const hookState = vi.hoisted(() => ({
  searchStatus: null as unknown,
  isSearching: false,
  options: null as null | {
    rideId?: string;
    enabled?: boolean;
    onStatusChange?: (status: unknown) => void;
  },
}));
const toastMock = vi.hoisted(() => vi.fn());

vi.mock("../hooks/useRideSearch", () => ({
  useRideSearch: (options: typeof hookState.options) => {
    hookState.options = options;
    return {
      searchStatus: hookState.searchStatus,
      isSearching: hookState.isSearching,
    };
  },
}));
vi.mock("@/shared/components/ui/use-toast", () => ({
  useToast: () => ({ toast: toastMock }),
}));

import { PassengerSearchStatus } from "./PassengerSearchStatus";

const status = (over: Record<string, unknown> = {}) => ({
  rideId: "ride-1",
  status: "searching",
  message: "Procurando motorista disponivel...",
  timestamp: "2026-12-18T10:00:00.000Z",
  ...over,
});

beforeEach(() => {
  hookState.searchStatus = null;
  hookState.isSearching = false;
  hookState.options = null;
  toastMock.mockClear();
});

describe("PassengerSearchStatus (onda 345B)", () => {
  it("sem status declara carregamento, não some da tela", () => {
    render(<PassengerSearchStatus rideId="ride-1" />);
    expect(screen.getByText("Carregando status da busca")).toBeTruthy();
  });

  it("rideId em branco declara corrida não identificada e não habilita a busca", () => {
    render(<PassengerSearchStatus rideId="   " />);
    expect(screen.getByText("Corrida não identificada")).toBeTruthy();
    expect(hookState.options?.enabled).toBe(false);
  });

  it("status de outra corrida nunca é exibido como fato da atual", () => {
    hookState.searchStatus = status({
      rideId: "ride-antiga",
      status: "driver_accepted",
      message: "Motorista confirmou!",
    });
    render(<PassengerSearchStatus rideId="ride-1" />);
    expect(screen.getByText("Carregando status da busca")).toBeTruthy();
    expect(screen.queryByText("Corrida confirmada")).toBeNull();
    expect(screen.queryByText("Motorista confirmou!")).toBeNull();
  });

  it("status desconhecido é fail-closed, sem título vazio nem sucesso", () => {
    hookState.searchStatus = status({ status: "estado_inventado", message: "" });
    render(<PassengerSearchStatus rideId="ride-1" />);
    expect(screen.getByText("Status desconhecido")).toBeTruthy();
    expect(screen.getByText(/não conseguimos interpretar/)).toBeTruthy();
    expect(screen.queryByText("Corrida confirmada")).toBeNull();
  });

  it("status unknown da 321B continua declarado, sem virar sucesso", () => {
    hookState.searchStatus = status({
      status: "unknown",
      message: "Nao foi possivel confirmar o estado da corrida.",
    });
    render(<PassengerSearchStatus rideId="ride-1" />);
    expect(screen.getByText("Estado não confirmado")).toBeTruthy();
    expect(screen.queryByText("Corrida confirmada")).toBeNull();
  });

  it("mensagem vazia não vira parágrafo em branco", () => {
    hookState.searchStatus = status({ message: "   " });
    render(<PassengerSearchStatus rideId="ride-1" />);
    expect(screen.getByText("Procurando motorista")).toBeTruthy();
    expect(screen.getByText("Atualização de status recebida.")).toBeTruthy();
  });

  it("busca em andamento não inventa percentual de progresso", () => {
    hookState.searchStatus = status();
    hookState.isSearching = true;
    const { container } = render(<PassengerSearchStatus rideId="ride-1" />);
    expect(screen.getByRole("progressbar")).toBeTruthy();
    expect(container.innerHTML).not.toContain("60%");
  });

  it("toast terminal dispara uma vez por corrida+status e ignora outra corrida", () => {
    const onStatusChange = vi.fn();
    hookState.searchStatus = status({ status: "driver_accepted" });
    render(<PassengerSearchStatus rideId="ride-1" onStatusChange={onStatusChange} />);
    const cb = hookState.options?.onStatusChange;
    act(() => {
      cb?.(status({ status: "driver_accepted" }));
      cb?.(status({ status: "driver_accepted" })); // realtime duplica a carga inicial
      cb?.(status({ rideId: "ride-antiga", status: "expired" }));
    });
    expect(toastMock).toHaveBeenCalledTimes(1);
    expect(toastMock.mock.calls[0][0].title).toBe("Motorista confirmado!");
    expect(onStatusChange).toHaveBeenCalledTimes(2);
    expect(onStatusChange.mock.calls.every(([s]) => s.rideId === "ride-1")).toBe(true);
  });
});
