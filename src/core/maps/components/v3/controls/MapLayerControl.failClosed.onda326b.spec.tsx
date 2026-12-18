import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { MapLayerControl } from "./MapLayerControl";

// Props malformadas chegam em runtime (config/JSON) apesar dos tipos.
const asProps = (value: Record<string, unknown>) =>
  value as unknown as Parameters<typeof MapLayerControl>[0];

describe("MapLayerControl fail-closed (onda 326B)", () => {
  it("caminho válido controlado: afirma visibilidade e emite toggle", () => {
    const onLayerToggle = vi.fn();
    render(
      <MapLayerControl
        enabled
        layers={["businesses", "events"]}
        visibleLayers={{ businesses: true, events: false }}
        onLayerToggle={onLayerToggle}
      />,
    );
    const businesses = screen.getByRole("button", { name: /Ocultar Negócio/ });
    expect(businesses).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(businesses);
    expect(onLayerToggle).toHaveBeenCalledWith("businesses", false);
    expect(
      screen.getByRole("button", { name: /Mostrar Evento/ }),
    ).toHaveAttribute("aria-pressed", "false");
  });

  it("enabled não comprovado não renderiza controle", () => {
    const { container, rerender } = render(
      <MapLayerControl enabled={false} layers={["businesses"]} />,
    );
    expect(container).toBeEmptyDOMElement();
    rerender(<MapLayerControl {...asProps({ layers: ["businesses"] })} />);
    expect(container).toBeEmptyDOMElement();
    rerender(
      <MapLayerControl
        {...asProps({ enabled: "true", layers: ["businesses"] })}
      />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("camada desconhecida/em branco/duplicada/não-string nunca vira botão", () => {
    const onLayerToggle = vi.fn();
    render(
      <MapLayerControl
        {...asProps({
          enabled: true,
          layers: [
            "businesses",
            "businesses",
            "admin_secret",
            "  ",
            42,
            null,
            "__proto__",
            "events",
          ],
          onLayerToggle,
        })}
      />,
    );
    expect(screen.getAllByRole("button")).toHaveLength(2);
    expect(screen.queryByText("admin_secret")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Ocultar Evento/ }));
    expect(onLayerToggle).toHaveBeenCalledTimes(1);
    expect(onLayerToggle).toHaveBeenCalledWith("events", false);
  });

  it("layers malformado ou sem camada provada é indisponível, não vazio silencioso", () => {
    const { rerender } = render(
      <MapLayerControl {...asProps({ enabled: true, layers: "businesses" })} />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent(/indispon/i);
    expect(screen.queryAllByRole("button")).toHaveLength(0);
    rerender(
      <MapLayerControl {...asProps({ enabled: true, layers: ["nope"] })} />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent(/indispon/i);
    rerender(<MapLayerControl enabled layers={[]} />);
    expect(screen.getByRole("alert")).toHaveTextContent(/indispon/i);
  });

  it("visibleLayers malformado não mostra todas as camadas como visíveis", () => {
    const { rerender } = render(
      <MapLayerControl
        {...asProps({
          enabled: true,
          layers: ["businesses", "user_location"],
          visibleLayers: null,
          onLayerToggle: vi.fn(),
        })}
      />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent(/indispon/i);
    expect(screen.queryAllByRole("button")).toHaveLength(0);
    rerender(
      <MapLayerControl
        {...asProps({
          enabled: true,
          layers: ["businesses"],
          visibleLayers: ["businesses"],
          onLayerToggle: vi.fn(),
        })}
      />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent(/indispon/i);
  });

  it("valor de visibilidade não-boolean desabilita a camada, nunca coage", () => {
    const onLayerToggle = vi.fn();
    render(
      <MapLayerControl
        {...asProps({
          enabled: true,
          layers: ["user_location", "businesses", "events", "services"],
          visibleLayers: {
            user_location: "false",
            businesses: false,
            events: 0,
          },
          onLayerToggle,
        })}
      />,
    );
    const userLocation = screen.getByRole("button", { name: /Você.*indispon/i });
    expect(userLocation).toBeDisabled();
    expect(userLocation).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(userLocation);
    fireEvent.click(screen.getByRole("button", { name: /Evento.*indispon/i }));
    expect(onLayerToggle).not.toHaveBeenCalled();
    // boolean comprovado e ausência (contrato do runtime: ausente = visível)
    expect(
      screen.getByRole("button", { name: /Mostrar Negócio/ }),
    ).toHaveAttribute("aria-pressed", "false");
    expect(
      screen.getByRole("button", { name: /Ocultar Serviço/ }),
    ).toHaveAttribute("aria-pressed", "true");
  });

  it("controlado sem callback não finge que alterna", () => {
    render(
      <MapLayerControl
        enabled
        layers={["businesses"]}
        visibleLayers={{ businesses: true }}
      />,
    );
    const button = screen.getByRole("button", { name: /Negócio/ });
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(button).toHaveAttribute("aria-pressed", "true");
  });

  it("onLayerToggle não-função desabilita sem quebrar no clique", () => {
    render(
      <MapLayerControl
        {...asProps({
          enabled: true,
          layers: ["businesses"],
          onLayerToggle: "toggle",
        })}
      />,
    );
    const button = screen.getByRole("button", { name: /Negócio/ });
    expect(button).toBeDisabled();
    expect(() => fireEvent.click(button)).not.toThrow();
  });

  it("não-controlado alterna internamente e camada re-adicionada não ressuscita estado stale", () => {
    const onLayerToggle = vi.fn();
    const { rerender } = render(
      <MapLayerControl
        enabled
        layers={["businesses", "events"]}
        onLayerToggle={onLayerToggle}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Ocultar Evento/ }));
    expect(onLayerToggle).toHaveBeenCalledWith("events", false);
    expect(
      screen.getByRole("button", { name: /Mostrar Evento/ }),
    ).toHaveAttribute("aria-pressed", "false");

    rerender(
      <MapLayerControl
        enabled
        layers={["businesses"]}
        onLayerToggle={onLayerToggle}
      />,
    );
    rerender(
      <MapLayerControl
        enabled
        layers={["businesses", "events"]}
        onLayerToggle={onLayerToggle}
      />,
    );
    expect(
      screen.getByRole("button", { name: /Ocultar Evento/ }),
    ).toHaveAttribute("aria-pressed", "true");
  });
});
