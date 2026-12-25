import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { MobilityRide } from "@/core/mobility/types/ride";

vi.mock("../DriverRidesList", () => ({
  DriverRidesList: (props: {
    rides: MobilityRide[];
    type: string;
    loading: boolean;
    onAccept?: (id: string) => void;
    onStart?: (id: string) => void;
    onComplete?: (id: string) => void;
    onCancel?: (id: string) => void;
  }) => (
    <div data-testid={`list-${props.type}-${props.rides[0]?.id ?? "empty"}`}>
      {props.onAccept && (
        <button onClick={() => props.onAccept?.(props.rides[0].id)}>
          aceitar-{props.rides[0].id}
        </button>
      )}
      {props.onStart && <span>iniciar-{props.rides[0].id}</span>}
      {props.onComplete && <span>concluir-{props.rides[0].id}</span>}
      {props.onCancel && <span>cancelar-{props.rides[0].id}</span>}
    </div>
  ),
}));

vi.mock("../DriverPassengerRideProgression", () => ({
  DriverPassengerRideProgression: () => null,
}));

import { CanonicalDriverRidesList } from "../CanonicalDriverRidesList";

const ride = (id: string, status: string): MobilityRide => ({ id, status });

describe("CanonicalDriverRidesList — gate de aceite (onda335b)", () => {
  it("oferta pré-aceite provada continua aceitável", () => {
    const onAccept = vi.fn();
    render(
      <CanonicalDriverRidesList
        rides={[ride("r1", "searching_driver"), ride("r2", "driver_assigned")]}
        type="available"
        loading={false}
        onAccept={onAccept}
      />,
    );
    fireEvent.click(screen.getByText("aceitar-r1"));
    fireEvent.click(screen.getByText("aceitar-r2"));
    expect(onAccept.mock.calls).toEqual([["r1"], ["r2"]]);
  });

  it("status fora do pré-aceite não oferece aceite", () => {
    render(
      <CanonicalDriverRidesList
        rides={[
          ride("done", "completed"),
          ride("gone", "cancelled_by_passenger"),
          ride("busy", "in_progress"),
          ride("mine", "driver_accepted"),
          ride("weird", "status_inventado"),
          ride("blank", "  "),
        ]}
        type="available"
        loading={false}
        onAccept={vi.fn()}
      />,
    );
    expect(screen.queryByText(/^aceitar-/)).toBeNull();
  });

  it("motorista suspenso não recebe aceite mesmo com oferta válida", () => {
    render(
      <CanonicalDriverRidesList
        rides={[ride("r1", "searching_driver")]}
        type="available"
        loading={false}
        isSuspended
        onAccept={vi.fn()}
      />,
    );
    expect(screen.queryByText("aceitar-r1")).toBeNull();
  });

  it("histórico e loading não expõem ação alguma", () => {
    const callbacks = {
      onAccept: vi.fn(),
      onStart: vi.fn(),
      onComplete: vi.fn(),
      onCancel: vi.fn(),
    };
    const { rerender } = render(
      <CanonicalDriverRidesList
        rides={[ride("h1", "in_progress")]}
        type="history"
        loading={false}
        {...callbacks}
      />,
    );
    expect(screen.queryByText(/^(aceitar|iniciar|concluir|cancelar)-/)).toBeNull();

    rerender(
      <CanonicalDriverRidesList
        rides={[ride("r1", "searching_driver")]}
        type="available"
        loading
        {...callbacks}
      />,
    );
    expect(screen.queryByText(/^(aceitar|iniciar|concluir|cancelar)-/)).toBeNull();
  });

  it("id em branco ou duplicado não gera ação duplicada", () => {
    render(
      <CanonicalDriverRidesList
        rides={[
          ride("  ", "searching_driver"),
          ride("r1", "searching_driver"),
          ride("r1", "searching_driver"),
        ]}
        type="available"
        loading={false}
        onAccept={vi.fn()}
      />,
    );
    expect(screen.getAllByText("aceitar-r1")).toHaveLength(1);
    expect(screen.queryByText("aceitar-  ")).toBeNull();
  });

  it("aceita segue a policy: concluir/cancelar só no estado permitido", () => {
    render(
      <CanonicalDriverRidesList
        rides={[ride("r1", "in_progress"), ride("r2", "completed")]}
        type="accepted"
        loading={false}
        onStart={vi.fn()}
        onComplete={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    expect(screen.getByText("concluir-r1")).toBeTruthy();
    expect(screen.queryByText("concluir-r2")).toBeNull();
    expect(screen.queryByText("cancelar-r2")).toBeNull();
  });
});
