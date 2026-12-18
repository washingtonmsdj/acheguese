import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { LazyMiniMap } from "../LazyMiniMap";

// MiniMap real puxa MapLibre; aqui ele é um dublê controlável: renderiza,
// ou lança em runtime (mesmo caminho de boundary que a rejeição do chunk
// lazy percorre). O retry precisa remontar e tentar de novo de verdade.
const miniMapState = vi.hoisted(() => ({
  shouldThrow: false,
  renders: 0,
}));

vi.mock("../MiniMap", async () => {
  const React = await import("react");
  return {
    MiniMap: (props: { title?: string; height?: string }) => {
      miniMapState.renders += 1;
      if (miniMapState.shouldThrow) {
        throw new Error("chunk/runtime do MiniMap falhou");
      }
      return React.createElement("div", {
        "data-testid": "minimap",
        "data-title": props.title,
        "data-height": props.height,
      });
    },
  };
});

describe("LazyMiniMap", () => {
  beforeEach(() => {
    miniMapState.shouldThrow = false;
    miniMapState.renders = 0;
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  it("carregando é rotulado e depois renderiza o mapa com as props", async () => {
    render(
      <LazyMiniMap latitude={-12.97} longitude={-38.5} title="Padaria" height="180px" />,
    );

    expect(screen.getByRole("status", { name: /carregando o mapa de padaria/i })).toBeTruthy();

    const map = await screen.findByTestId("minimap");
    expect(map.getAttribute("data-title")).toBe("Padaria");
    expect(map.getAttribute("data-height")).toBe("180px");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("falha vira alerta rotulado com retry, sem derrubar o entorno nem navegar", async () => {
    miniMapState.shouldThrow = true;
    const onParentClick = vi.fn();

    render(
      <div>
        <p>Conteúdo da página</p>
        {/* Consumidor real envolve o preview em <Link>/overlay clicável. */}
        <a href="/territorio/mapa" onClick={onParentClick}>
          <LazyMiniMap latitude={-12.97} longitude={-38.5} title="Padaria" />
        </a>
      </div>,
    );

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toMatch(/não foi possível carregar o mapa de padaria/i);
    expect(screen.getByText("Conteúdo da página")).toBeTruthy();
    expect(screen.queryByTestId("minimap")).toBeNull();

    // Retry com a falha resolvida remonta e mostra o mapa de verdade.
    miniMapState.shouldThrow = false;
    fireEvent.click(
      screen.getByRole("button", { name: /tentar carregar o mapa de padaria novamente/i }),
    );

    expect(await screen.findByTestId("minimap")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(onParentClick).not.toHaveBeenCalled();
  });

  it("retry com falha persistente mantém o alerta (sem sucesso falso) e tenta de novo", async () => {
    miniMapState.shouldThrow = true;

    render(<LazyMiniMap latitude={-12.97} longitude={-38.5} />);

    expect(await screen.findByRole("alert")).toBeTruthy();
    const rendersBeforeRetry = miniMapState.renders;
    expect(rendersBeforeRetry).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole("button", { name: /tentar carregar o mapa novamente/i }));

    // Tentou renderizar de novo e continua honesto: alerta, nenhum mapa.
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(miniMapState.renders).toBeGreaterThan(rendersBeforeRetry);
    expect(screen.queryByTestId("minimap")).toBeNull();
  });
});
