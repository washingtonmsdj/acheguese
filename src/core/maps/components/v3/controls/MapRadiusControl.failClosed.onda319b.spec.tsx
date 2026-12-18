import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { MapRadiusControl } from "./MapRadiusControl";

describe("MapRadiusControl fail-closed (onda 319B)", () => {
  it("respeita min/max: opções fora do limite não aparecem nem são aplicadas", () => {
    const onRadiusChange = vi.fn();
    render(<MapRadiusControl initialRadius={5} minRadius={2} maxRadius={10} onRadiusChange={onRadiusChange} />);
    expect(screen.queryByRole("button", { name: "1 km" })).toBeNull();
    expect(screen.queryByRole("button", { name: "50 km" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Aplicar busca em 5 km/ }));
    expect(onRadiusChange).toHaveBeenCalledWith(5);
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY, 0, -3, 999, "5", null])(
    "initialRadius inválido (%s) nunca é aplicado nem afirmado",
    (initialRadius) => {
      const onRadiusChange = vi.fn();
      render(
        <MapRadiusControl
          initialRadius={initialRadius as never}
          onRadiusChange={onRadiusChange}
        />,
      );
      const apply = screen.getByRole("button", { name: /Aplicar busca/ });
      expect(apply).toBeDisabled();
      fireEvent.click(apply);
      expect(onRadiusChange).not.toHaveBeenCalled();
      expect(document.body.textContent).not.toMatch(/NaN|Infinity|999 km|-3 km/);
    },
  );

  it("limites incoerentes (min>max, NaN, zero) tornam o controle indisponível, sem aplicar", () => {
    const onRadiusChange = vi.fn();
    const { rerender } = render(
      <MapRadiusControl initialRadius={5} minRadius={20} maxRadius={10} onRadiusChange={onRadiusChange} />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent(/indisponível/i);
    expect(screen.queryByRole("button", { name: /Aplicar/ })).toBeNull();
    rerender(<MapRadiusControl initialRadius={5} minRadius={Number.NaN} onRadiusChange={onRadiusChange} />);
    expect(screen.getByRole("alert")).toBeTruthy();
    rerender(<MapRadiusControl initialRadius={5} maxRadius={0} onRadiusChange={onRadiusChange} />);
    expect(screen.getByRole("alert")).toBeTruthy();
    expect(onRadiusChange).not.toHaveBeenCalled();
  });

  it("sem onRadiusChange, aplicar fica desabilitado (sucesso nunca falso)", () => {
    render(<MapRadiusControl initialRadius={5} />);
    expect(screen.getByRole("button", { name: /Aplicar busca em 5 km/ })).toBeDisabled();
  });

  it("ativo com raio inválido não afirma resultados; contadores inválidos não são apresentados", () => {
    render(
      <MapRadiusControl
        initialRadius={Number.NaN}
        isActive
        counts={{ businesses: -2, events: Number.NaN, alerts: 1.5, touristPoints: 0, classifieds: 3 }}
      />,
    );
    expect(document.body.textContent).not.toMatch(/Mostrando resultados/);
    expect(screen.getByRole("alert")).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/-2|NaN|1\.5/);
  });

  it("ativo válido mostra raio e contadores comprovados, inclusive classificados e zero", () => {
    render(
      <MapRadiusControl
        initialRadius={10}
        isActive
        onDisable={vi.fn()}
        counts={{ businesses: 0, classifieds: 3 }}
      />,
    );
    expect(screen.getByText(/Mostrando resultados em/)).toHaveTextContent("10 km");
    expect(document.body.textContent).toContain("3");
    expect(document.body.textContent).toContain("0");
  });

  it("mudança do raio inicial pelo pai sincroniza (sem raio stale afirmado como ativo)", () => {
    const { rerender } = render(<MapRadiusControl initialRadius={5} isActive onDisable={vi.fn()} />);
    expect(screen.getByText(/Mostrando resultados em/)).toHaveTextContent("5 km");
    rerender(<MapRadiusControl initialRadius={20} isActive onDisable={vi.fn()} />);
    expect(screen.getByText(/Mostrando resultados em/)).toHaveTextContent("20 km");
    rerender(<MapRadiusControl initialRadius={999} isActive onDisable={vi.fn()} />);
    expect(document.body.textContent).not.toMatch(/Mostrando resultados/);
  });

  it("selecionar opção válida emite preview e aplica o mesmo raio", () => {
    const onRadiusPreview = vi.fn();
    const onRadiusChange = vi.fn();
    render(
      <MapRadiusControl
        initialRadius={5}
        onRadiusPreview={onRadiusPreview}
        onRadiusChange={onRadiusChange}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "10 km" }));
    expect(onRadiusPreview).toHaveBeenCalledWith(10);
    fireEvent.click(screen.getByRole("button", { name: /Aplicar busca em 10 km/ }));
    expect(onRadiusChange).toHaveBeenCalledWith(10);
  });
});
