import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MiniMap } from "../MiniMap";
import { loadMapLibreRuntime } from "@/core/maps/runtime/loadMapLibreRuntime";

vi.mock("@/core/maps/runtime/loadMapLibreRuntime", () => ({
  loadMapLibreRuntime: vi.fn(),
}));

const loadRuntimeMock = vi.mocked(loadMapLibreRuntime);

interface FakeMarkerInstance {
  element: HTMLElement;
  togglePopup: ReturnType<typeof vi.fn>;
  setPopup: ReturnType<typeof vi.fn>;
}

const markers: FakeMarkerInstance[] = [];
const addSource = vi.fn();
const mapConstructor = vi.fn();

function fakeRuntime() {
  class FakeMap {
    constructor(options: unknown) {
      mapConstructor(options);
    }
    setMissingStyleImageResolver = vi.fn();
    on = vi.fn();
    once = vi.fn((_event: string, callback: () => void) => callback());
    addControl = vi.fn();
    addSource = addSource;
    addLayer = vi.fn();
    fitBounds = vi.fn();
    remove = vi.fn();
  }
  class FakeMarker {
    element: HTMLElement;
    togglePopup = vi.fn();
    setPopup = vi.fn(() => this);
    setLngLat = vi.fn(() => this);
    addTo = vi.fn(() => {
      document.body.appendChild(this.element);
      return this;
    });
    remove = vi.fn();
    constructor(options: { element: HTMLElement }) {
      this.element = options.element;
      markers.push(this);
    }
  }
  class FakePopup {
    setDOMContent = vi.fn(() => this);
  }
  class FakeLngLatBounds {
    extend = vi.fn();
  }
  return {
    Map: FakeMap,
    Marker: FakeMarker,
    Popup: FakePopup,
    NavigationControl: class {},
    LngLatBounds: FakeLngLatBounds,
  };
}

beforeEach(() => {
  markers.length = 0;
  addSource.mockClear();
  mapConstructor.mockClear();
  loadRuntimeMock.mockReset();
  loadRuntimeMock.mockResolvedValue(fakeRuntime() as never);
  vi.spyOn(window, "getComputedStyle").mockReturnValue({
    getPropertyValue: () => "0 0% 0%",
  } as CSSStyleDeclaration);
});

afterEach(() => {
  cleanup();
  document.body.replaceChildren();
});

describe("MiniMap coordenadas e estados honestos (onda 287B)", () => {
  it.each([
    ["placeholder 0,0", 0, 0],
    ["latitude fora de faixa", 91, -38.5],
    ["longitude fora de faixa", -13, -181],
    ["NaN", Number.NaN, -38.5],
  ])("coordenada inválida (%s) não inventa pin nem carrega o mapa", async (_label, latitude, longitude) => {
    render(<MiniMap latitude={latitude} longitude={longitude} title="Loja X" />);

    expect(await screen.findByText(/localização indisponível/i)).toBeTruthy();
    expect(loadRuntimeMock).not.toHaveBeenCalled();
    expect(mapConstructor).not.toHaveBeenCalled();
  });

  it("falha ao carregar o runtime vira erro com retry, não caixa vazia", async () => {
    loadRuntimeMock.mockRejectedValueOnce(new Error("chunk falhou"));
    render(<MiniMap latitude={-13.003} longitude={-38.458} title="Loja X" />);

    const retry = await screen.findByRole("button", { name: /tentar novamente/i });
    expect(screen.getByRole("alert")).toBeTruthy();

    fireEvent.click(retry);
    await waitFor(() => expect(mapConstructor).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("pin com popup é operável por teclado (Enter alterna o popup)", async () => {
    render(
      <MiniMap
        latitude={-13.003}
        longitude={-38.458}
        title="Loja X"
        description="Rua A, 1"
      />,
    );

    const pin = await screen.findByRole("button", { name: /loja x/i });
    expect(pin.tabIndex).toBe(0);
    fireEvent.keyDown(pin, { key: "Enter" });
    expect(markers[0].togglePopup).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(pin, { key: " " });
    expect(markers[0].togglePopup).toHaveBeenCalledTimes(2);
  });

  it("mapa não interativo não expõe pin focável", async () => {
    render(
      <MiniMap latitude={-13.003} longitude={-38.458} title="Loja X" interactive={false} />,
    );

    await waitFor(() => expect(markers).toHaveLength(1));
    expect(markers[0].element.getAttribute("role")).not.toBe("button");
    expect(markers[0].element.tabIndex).toBe(-1);
  });

  it("rota com coordenada inválida não é desenhada (sem trajeto inventado)", async () => {
    render(
      <MiniMap
        latitude={-13.003}
        longitude={-38.458}
        title="Loja X"
        routeCoordinates={[
          [-38.458, -13.003],
          [0, 0],
        ]}
      />,
    );

    await waitFor(() => expect(mapConstructor).toHaveBeenCalledTimes(1));
    expect(addSource).not.toHaveBeenCalled();
  });

  it("rota válida continua desenhada", async () => {
    render(
      <MiniMap
        latitude={-13.003}
        longitude={-38.458}
        title="Loja X"
        routeCoordinates={[
          [-38.458, -13.003],
          [-38.46, -13.01],
        ]}
      />,
    );

    await waitFor(() => expect(addSource).toHaveBeenCalledTimes(1));
  });
});
