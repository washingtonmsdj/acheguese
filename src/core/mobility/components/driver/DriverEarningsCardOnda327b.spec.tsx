import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DriverEarningsCard } from "./DriverEarningsCard";

const valid = { today: 10, week: 50, month: 80, total: 200 };

describe("DriverEarningsCard (onda 327b)", () => {
  it("valores provados renderizam e clique reporta o período", () => {
    const onCardClick = vi.fn();
    render(<DriverEarningsCard earnings={valid} onCardClick={onCardClick} />);
    expect(screen.getByText(/200/)).toBeTruthy();
    fireEvent.click(screen.getByText("Semana"));
    expect(onCardClick).toHaveBeenCalledWith("week");
  });

  it("zero provado continua zero (não vira indisponível)", () => {
    render(
      <DriverEarningsCard
        earnings={{ today: 0, week: 0, month: 0, total: 0 }}
      />,
    );
    expect(screen.queryByText(/indispon/i)).toBeNull();
    expect(screen.getAllByText(/R\$\s*0/).length).toBe(4);
  });

  it.each([
    ["NaN", { ...valid, today: Number.NaN }],
    ["infinito", { ...valid, total: Number.POSITIVE_INFINITY }],
    ["negativo", { ...valid, week: -5 }],
    ["ausente", { ...valid, month: undefined }],
    ["hoje maior que semana", { ...valid, today: 60 }],
    ["semana maior que total", { ...valid, week: 300 }],
    ["mês maior que total", { ...valid, month: 300 }],
    ["hoje maior que mês", { ...valid, today: 90, week: 100 }],
  ])("%s: indisponível, sem valor afirmado nem clique", (_label, earnings) => {
    const onCardClick = vi.fn();
    render(
      <DriverEarningsCard
        earnings={earnings as never}
        onCardClick={onCardClick}
      />,
    );
    expect(screen.getByText(/Ganhos indisponíveis/i)).toBeTruthy();
    expect(screen.queryByText(/R\$/)).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
    expect(onCardClick).not.toHaveBeenCalled();
  });

  it("earnings nulo não derruba a tela", () => {
    render(<DriverEarningsCard earnings={null as never} />);
    expect(screen.getByText(/Ganhos indisponíveis/i)).toBeTruthy();
  });

  it("sem onCardClick não finge botão clicável", () => {
    render(<DriverEarningsCard earnings={valid} />);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByText(/200/)).toBeTruthy();
  });
});
