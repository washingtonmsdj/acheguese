import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { StatusTimeline } from "./StatusTimeline";
import type { RideRequest } from "@/core/mobility/types";

const PAST = "2026-12-18T08:00:00.000Z";
const ride = (over: Record<string, unknown> = {}): RideRequest =>
  ({
    id: "ride-1",
    status: "searching_driver",
    created_at: PAST,
    ...over,
  }) as unknown as RideRequest;

describe("StatusTimeline honestidade (onda 332B mobilidade1)", () => {
  it("expirada não mostra etapas futuras pendentes como se buscasse motorista", () => {
    render(<StatusTimeline ride={ride({ status: "expired" })} />);
    expect(screen.getByText("Expirada sem motorista")).toBeTruthy();
    expect(screen.getByText("Pedido criado")).toBeTruthy();
    expect(screen.queryByText("Buscando motorista")).toBeNull();
    expect(screen.queryByText("Concluída")).toBeNull();
  });

  it("falha e entrega fora da linha do passageiro têm estado próprio, sem embarque inventado", () => {
    const { rerender } = render(
      <StatusTimeline ride={ride({ status: "failed", started_at: PAST })} />,
    );
    expect(screen.getByText("Corrida falhou")).toBeTruthy();
    expect(screen.queryByText("Concluída")).toBeNull();

    rerender(
      <StatusTimeline ride={ride({ status: "in_delivery" })} />,
    );
    expect(screen.getByText("Entrega em andamento")).toBeTruthy();
    expect(screen.queryByText("Passageiro embarcou")).toBeNull();
  });

  it("status desconhecido não afirma progresso nem pendência", () => {
    render(<StatusTimeline ride={ride({ status: "???", created_at: null })} />);
    expect(screen.getByText("Status em atualização")).toBeTruthy();
    expect(screen.queryByText("Pedido criado")).toBeNull();
    expect(screen.queryByText("Estado atual")).toBeNull();
  });

  it("timestamp futuro/inválido de etapa futura não conclui a etapa nem quebra a tela", () => {
    render(
      <StatusTimeline
        ride={ride({
          completed_at: "2999-01-01T00:00:00.000Z",
          accepted_at: "não-é-data",
        })}
      />,
    );
    expect(screen.getByText("Buscando motorista")).toBeTruthy();
    expect(screen.getByText("Estado atual")).toBeTruthy();
    // Etapa concluída futura não ganha o verde de concluída via timestamp.
    const completedLabel = screen.getByText("Concluída");
    expect(completedLabel.className).toContain("text-muted-foreground");
  });

  it("cancelada com cancelled_at inválido não quebra e mantém o fato", () => {
    render(
      <StatusTimeline
        ride={ride({ status: "cancelled", cancelled_at: "lixo" })}
      />,
    );
    expect(screen.getByText("Cancelada")).toBeTruthy();
    expect(screen.queryByText("Concluída")).toBeNull();
  });

  it("fluxo normal do passageiro segue íntegro", () => {
    render(
      <StatusTimeline
        ride={ride({ status: "driver_arriving", accepted_at: PAST })}
      />,
    );
    expect(screen.getByText("Motorista a caminho")).toBeTruthy();
    expect(screen.getByText("Estado atual")).toBeTruthy();
    expect(screen.getByText("Concluída")).toBeTruthy();
  });
});
