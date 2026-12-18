import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { RideInfo } from "./RideInfo";
import { RideRoute } from "./RideRoute";

describe("RideInfo/RideRoute onda341b (passageiro, sem fato inventado)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 18, 12, 0, 0));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("horário de hoje mostra só a hora; outro dia mostra a data junto", () => {
    const { rerender } = render(
      <RideInfo departureTime="2026-12-18T14:30:00" />,
    );
    expect(screen.getByText("14:30")).toBeTruthy();

    rerender(<RideInfo departureTime="2026-12-19T09:05:00" />);
    expect(screen.getByText("19/12 09:05")).toBeTruthy();

    rerender(<RideInfo departureTime="2027-01-02T09:05:00" />);
    expect(screen.getByText("02/01/2027 09:05")).toBeTruthy();
  });

  it("data sem hora, data impossível e lixo não viram horário exibido", () => {
    for (const value of [
      "2026-12-18",
      "2026-02-30T10:00:00",
      "2026-12-18T25:00:00",
      "0",
      "   ",
    ]) {
      const { container, unmount } = render(
        <RideInfo departureTime={value} />,
      );
      expect(container.textContent).toBe("");
      unmount();
    }
  });

  it("preço fora do contrato some sem quebrar; zero válido continua zero", () => {
    for (const price of [Number.NaN, Number.POSITIVE_INFINITY, -5, 10.999]) {
      const { container, unmount } = render(<RideInfo price={price} />);
      expect(container.textContent).toBe("");
      unmount();
    }

    const { rerender } = render(<RideInfo price={0} />);
    expect(screen.getByText(/R\$\s?0,00/)).toBeTruthy();
    rerender(<RideInfo price={12.5} />);
    expect(screen.getByText(/R\$\s?12,50/)).toBeTruthy();
  });

  it("origem/destino só com espaços são ausência declarada, texto é aparado", () => {
    const { rerender } = render(
      <RideRoute origin="   " destination={"\t\n"} />,
    );
    expect(screen.getByText("Origem não informada")).toBeTruthy();
    expect(screen.getByText("Destino não informado")).toBeTruthy();

    rerender(<RideRoute origin="  Rua A, 10  " destination=" Rua B, 20 " />);
    expect(screen.getByText("Rua A, 10")).toBeTruthy();
    expect(screen.getByText("Rua B, 20")).toBeTruthy();
  });
});
