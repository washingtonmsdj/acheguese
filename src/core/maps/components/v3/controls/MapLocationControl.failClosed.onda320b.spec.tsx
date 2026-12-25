import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { MapLocationControl } from "./MapLocationControl";

describe("MapLocationControl fail-closed (onda 320B)", () => {
  it.each([Number.NaN, Number.POSITIVE_INFINITY, 0, -5, "12", true, null])(
    "precisão não provada (%s) nunca é afirmada",
    (accuracy) => {
      render(
        <MapLocationControl
          onRequestLocation={vi.fn()}
          hasLocation
          isHighAccuracy
          accuracy={accuracy as never}
        />,
      );
      expect(document.body.textContent).not.toMatch(/±|NaN|Infinity/);
    },
  );

  it("precisão provada é afirmada sem arredondar para baixo; sinal verde só abaixo do limiar SSOT", () => {
    const { container, rerender } = render(
      <MapLocationControl onRequestLocation={vi.fn()} hasLocation isHighAccuracy accuracy={12.2} />,
    );
    expect(screen.getByText("±13m")).toBeTruthy();
    expect(container.querySelector(".bg-territory-success")).toBeTruthy();

    // Flag contradizendo a precisão (5 km = fallback IP) não vira sinal verde.
    rerender(
      <MapLocationControl onRequestLocation={vi.fn()} hasLocation isHighAccuracy accuracy={5000} />,
    );
    expect(screen.getByText("±5,0 km")).toBeTruthy();
    expect(container.querySelector(".bg-territory-success")).toBeNull();
    expect(container.querySelector(".bg-territory-warning")).toBeTruthy();
  });

  it("erro vence localização anterior: sem badge de precisão nem afirmação de encontrada", () => {
    render(
      <MapLocationControl
        onRequestLocation={vi.fn()}
        hasLocation
        accuracy={10}
        error="GPS indisponível"
      />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent(/Não foi possível localizar/);
    expect(document.body.textContent).not.toMatch(/±|Localização encontrada/);
    expect(screen.getByRole("button", { name: "Minha localização" })).toHaveAttribute(
      "title",
      "Usar minha localização",
    );
  });

  it("permissão negada sem erro também é mostrada; erro em branco não inventa alerta", () => {
    const { rerender } = render(
      <MapLocationControl onRequestLocation={vi.fn()} permissionDenied />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent(/Localização bloqueada/);

    rerender(<MapLocationControl onRequestLocation={vi.fn()} error={"   " as never} />);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("fechar um alerta não esconde o próximo erro diferente", () => {
    const { rerender } = render(
      <MapLocationControl onRequestLocation={vi.fn()} error="falha A" />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Fechar aviso de localização" }));
    expect(screen.queryByRole("alert")).toBeNull();

    rerender(<MapLocationControl onRequestLocation={vi.fn()} error="falha B" />);
    expect(screen.getByRole("alert")).toHaveTextContent(/Não foi possível localizar/);
  });

  it("sem onRequestLocation o botão fica desabilitado (clique nunca é sucesso falso nem quebra)", () => {
    render(<MapLocationControl onRequestLocation={undefined as never} />);
    const button = screen.getByRole("button", { name: "Minha localização" });
    expect(button).toBeDisabled();
    fireEvent.click(button);
  });

  it("caminho válido: clique pede localização e limpa o alerta anterior", () => {
    const onRequestLocation = vi.fn();
    render(
      <MapLocationControl onRequestLocation={onRequestLocation} error="falha A" />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Minha localização" }));
    expect(onRequestLocation).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
