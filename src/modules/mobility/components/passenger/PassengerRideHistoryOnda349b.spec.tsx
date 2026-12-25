import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { PassengerRideHistory } from "./PassengerRideHistory";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const ride = (over: Record<string, unknown> = {}): any => ({
  id: "ride-1",
  passenger_profile_id: "p1",
  origin: "Centro",
  destination: "Pituba",
  origin_address: "Centro",
  destination_address: "Pituba",
  origin_lat: null,
  origin_lng: null,
  destination_lat: null,
  destination_lng: null,
  status: "completed",
  payment_method: "pix",
  payment_status: null,
  created_at: "2026-12-10T12:00:00.000Z",
  updated_at: "2026-12-10T13:00:00.000Z",
  completed_at: "2026-12-10T13:00:00.000Z",
  final_price: 30,
  rating: 5,
  ...over,
});

const renderHistory = (
  completed: unknown[],
  cancelled: unknown[] = [],
  onRate = vi.fn(),
) =>
  render(
    <PassengerRideHistory
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      completedRides={completed as any}
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      cancelledRides={cancelled as any}
      onRate={onRate}
    />,
  );

describe("PassengerRideHistory (onda 349B)", () => {
  it("gasto registrado soma só valor realizado (final/actual), nunca o sugerido", () => {
    renderHistory([
      ride({ id: "a", final_price: null, suggested_price: 99 }),
      ride({ id: "b", final_price: null, actual_fare: 20, suggested_price: 99 }),
    ]);
    // 20 realizado; os 99 sugeridos não viram gasto.
    expect(screen.getByText("R$ 20")).toBeTruthy();
    expect(screen.queryByText("R$ 218")).toBeNull();
    // Sugerido, quando exibido, é rotulado como sugerido.
    expect(screen.getByText(/sugerido/i)).toBeTruthy();
  });

  it("avaliação fora de 1–5 não conta como avaliada nem acende estrela", () => {
    const onRate = vi.fn();
    const { container } = renderHistory(
      [ride({ rating: 99 }), ride({ id: "b", rating: { rating: 0 } })],
      [],
      onRate,
    );
    expect(screen.getAllByText("Avaliar motorista")).toHaveLength(2);
    expect(container.querySelectorAll(".fill-warning")).toHaveLength(0);
  });

  it("mesma corrida nas duas listas conta uma vez só (total e gasto)", () => {
    renderHistory([ride({})], [ride({ status: "cancelled" })]);
    expect(screen.getByText("1 operação encontrada")).toBeTruthy();
    expect(screen.getByText("R$ 30")).toBeTruthy();
  });

  it("data sem hora ou impossível é ausência declarada, sem horário inventado", () => {
    renderHistory([
      ride({ completed_at: "2026-12-10", updated_at: "2026-12-10" }),
      ride({ id: "b", completed_at: "2026-02-30T10:00:00.000Z" }),
    ]);
    expect(screen.getAllByText("Data indisponível")).toHaveLength(2);
  });

  it("corrida sem data provada não passa no filtro de período", () => {
    renderHistory([ride({ completed_at: "lixo", updated_at: "lixo" })]);
    fireEvent.click(screen.getByText("Filtros"));
    fireEvent.change(screen.getByLabelText("Data inicial"), {
      target: { value: "2026-12-01" },
    });
    expect(
      screen.getByText("Nenhuma operação encontrada com esses filtros."),
    ).toBeTruthy();
  });

  it("origem/destino só com espaços são ausência declarada", () => {
    renderHistory([
      ride({ origin: "   ", origin_address: "  ", destination: " ", destination_address: "" }),
    ]);
    expect(screen.getByText("Origem não informada")).toBeTruthy();
    expect(screen.getByText("Destino não informado")).toBeTruthy();
  });

  it("faixa de preço invertida é declarada, não filtro silencioso", () => {
    renderHistory([ride({})]);
    fireEvent.click(screen.getByText("Filtros"));
    fireEvent.change(screen.getByPlaceholderText("Mínimo"), {
      target: { value: "50" },
    });
    fireEvent.change(screen.getByLabelText("Preço máximo"), {
      target: { value: "10" },
    });
    expect(screen.getByRole("alert")).toBeTruthy();
    expect(
      screen.getByText("Nenhuma operação encontrada com esses filtros."),
    ).toBeTruthy();
  });
});
