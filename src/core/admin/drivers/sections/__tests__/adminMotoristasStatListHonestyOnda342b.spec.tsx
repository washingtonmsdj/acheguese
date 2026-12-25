import { render, screen } from "@testing-library/react";
import { Users } from "lucide-react";
import { describe, expect, it, vi } from "vitest";

vi.mock("../../components/cards", () => ({
  DriverCard: ({ driver }: { driver: { id: string; name: string } }) => (
    <div data-testid="driver-card">{`${driver.id}:${driver.name}`}</div>
  ),
}));

import { StatCard } from "../../components/cards/StatCard";
import { AdminMotoristasListSection } from "../AdminMotoristasListSection";

const actions = {
  onReview: vi.fn(),
  onSuspend: vi.fn(),
  onReactivate: vi.fn(),
  onViewHistory: vi.fn(),
};

function stat(value: unknown, label: unknown = "Total") {
  return { label, value, icon: Users, color: "text-foreground" } as never;
}

describe("onda342b StatCard (admin motoristas)", () => {
  it("contagem provada renderiza, inclusive zero", () => {
    render(<StatCard stat={stat(0)} />);
    expect(screen.getByText("0")).toBeTruthy();
    render(<StatCard stat={stat(42)} />);
    expect(screen.getByText("42")).toBeTruthy();
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY, -3, 2.5, "abc", "-3", "2.5", "", null, undefined, true])(
    "valor fora do contrato (%s) não vira fato",
    (value) => {
      const { container } = render(<StatCard stat={stat(value)} />);
      expect(container.textContent).toContain("—");
      expect(container.textContent).not.toMatch(/NaN|Infinity|-3|2\.5|abc/);
    },
  );

  it("rótulo em branco e stat ausente não quebram nem inventam", () => {
    const { container, rerender } = render(<StatCard stat={stat(7, "   ")} />);
    expect(container.textContent).toContain("Indicador");
    expect(container.textContent).toContain("7");
    rerender(<StatCard stat={null as never} />);
    expect(container.textContent).toContain("—");
  });
});

describe("onda342b AdminMotoristasListSection", () => {
  it("deduplica por id (trim) mantendo o primeiro, com alerta honesto", () => {
    render(
      <AdminMotoristasListSection
        drivers={
          [
            { id: " d1 ", name: "Ana" },
            { id: "d1", name: "Ana duplicada" },
            { id: "d2", name: "Beto" },
          ] as never
        }
        actions={actions}
      />,
    );
    const cards = screen.getAllByTestId("driver-card");
    expect(cards).toHaveLength(2);
    expect(cards[0].textContent).toContain("Ana");
    expect(screen.queryByText(/duplicada/)).toBeNull();
    expect(screen.getByRole("alert").textContent).toMatch(/duplicados ou sem identificação/);
  });

  it("linhas sem identidade provada não montam card de ação", () => {
    render(
      <AdminMotoristasListSection
        drivers={[{ id: "  ", name: "Sem id" }, null, { id: 9, name: "Id numérico" }] as never}
        actions={actions}
      />,
    );
    expect(screen.queryAllByTestId("driver-card")).toHaveLength(0);
    expect(screen.getByRole("alert")).toBeTruthy();
  });

  it("lista fora do contrato é erro, não vazio; lista vazia provada segue vazia", () => {
    const { rerender } = render(
      <AdminMotoristasListSection drivers={null as never} actions={actions} />,
    );
    expect(screen.getByRole("alert")).toBeTruthy();
    rerender(<AdminMotoristasListSection drivers={[]} actions={actions} />);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryAllByTestId("driver-card")).toHaveLength(0);
  });

  it("lista íntegra renderiza sem alerta", () => {
    render(
      <AdminMotoristasListSection
        drivers={[{ id: "d1", name: "Ana" }] as never}
        actions={actions}
      />,
    );
    expect(screen.getAllByTestId("driver-card")).toHaveLength(1);
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
