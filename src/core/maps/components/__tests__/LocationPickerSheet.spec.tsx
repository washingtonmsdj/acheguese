import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const maps: Array<{
    options: { center: [number, number] };
    handlers: Record<string, (event?: unknown) => void>;
    remove: () => void;
  }> = [];
  const markers: Array<{ lngLat: [number, number] | null }> = [];
  const geo: {
    error: string | null;
    onSuccess:
      | ((coords: {
          latitude: number;
          longitude: number;
          accuracy: number;
        }) => void)
      | null;
  } = { error: null, onSuccess: null };

  class FakeMap {
    options: { center: [number, number] };
    handlers: Record<string, (event?: unknown) => void> = {};
    constructor(options: { center: [number, number] }) {
      this.options = options;
      maps.push(this);
    }
    addControl() {}
    on(event: string, handler: (event?: unknown) => void) {
      this.handlers[event] = handler;
      if (event === "load") handler();
    }
    flyTo() {}
    remove() {}
  }
  class FakeMarker {
    lngLat: [number, number] | null = null;
    constructor() {
      markers.push(this);
    }
    setLngLat(lngLat: [number, number]) {
      this.lngLat = lngLat;
      return this;
    }
    addTo() {
      return this;
    }
    on() {}
    getLngLat() {
      return { lat: this.lngLat?.[1] ?? 0, lng: this.lngLat?.[0] ?? 0 };
    }
    remove() {}
  }
  class FakeControl {}

  const runtime = {
    Map: FakeMap,
    Marker: FakeMarker,
    NavigationControl: FakeControl,
    AttributionControl: FakeControl,
  };
  return {
    maps,
    markers,
    geo,
    loadRuntime: vi.fn(async () => runtime),
    resetRuntime: () => runtime,
  };
});

vi.mock("@/core/maps/runtime/loadMapLibreRuntime", () => ({
  loadMapLibreRuntime: mocks.loadRuntime,
}));

vi.mock("@/shared/hooks/useRobustGeolocation", () => ({
  useRobustGeolocation: (options: {
    onSuccess?: (coords: {
      latitude: number;
      longitude: number;
      accuracy: number;
    }) => void;
  }) => {
    mocks.geo.onSuccess = options.onSuccess ?? null;
    return {
      loading: false,
      error: mocks.geo.error,
      requestLocation: vi.fn(async () => undefined),
    };
  },
}));

import { LocationPickerSheet } from "../LocationPickerSheet";
import { isProvenPickerCoordinate } from "../locationPickerCoordinate";

async function flushMapLoad() {
  await act(async () => {
    vi.advanceTimersByTime(300);
  });
  await act(async () => undefined);
}

function renderPicker(
  props: Partial<React.ComponentProps<typeof LocationPickerSheet>> = {},
) {
  const onConfirm = vi.fn();
  render(
    <LocationPickerSheet
      open={false}
      inline
      onOpenChange={() => undefined}
      onConfirm={onConfirm}
      {...props}
    />,
  );
  return { onConfirm };
}

describe("LocationPickerSheet — ponto comprovado (onda 289B)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mocks.maps.length = 0;
    mocks.markers.length = 0;
    mocks.geo.error = null;
    mocks.geo.onSuccess = null;
    mocks.loadRuntime.mockClear();
    mocks.loadRuntime.mockImplementation(async () => mocks.resetRuntime());
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("isProvenPickerCoordinate rejeita parcial, fora de faixa, NaN e (0,0)", () => {
    expect(isProvenPickerCoordinate(-12.97, -38.5)).toBe(true);
    expect(isProvenPickerCoordinate(0, -38.5)).toBe(true);
    expect(isProvenPickerCoordinate(-12.97, undefined)).toBe(false);
    expect(isProvenPickerCoordinate(undefined, -38.5)).toBe(false);
    expect(isProvenPickerCoordinate(999, -38.5)).toBe(false);
    expect(isProvenPickerCoordinate(Number.NaN, -38.5)).toBe(false);
    expect(isProvenPickerCoordinate(0, 0)).toBe(false);
  });

  it("sem ponto inicial, confirmar fica bloqueado até ajustar o pin", async () => {
    const { onConfirm } = renderPicker();
    await flushMapLoad();

    expect(screen.getByText(/Ponto não confirmado/)).toBeTruthy();
    const confirm = screen.getByRole("button", { name: /Confirmar ponto/ });
    expect((confirm as HTMLButtonElement).disabled).toBe(true);

    act(() => {
      mocks.maps[0]?.handlers.click?.({
        lngLat: { lat: -12.98, lng: -38.51 },
      });
    });

    expect((confirm as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(confirm);
    expect(onConfirm).toHaveBeenCalledWith(-12.98, -38.51);
  });

  it("coordenada inicial inválida é ignorada com alerta, nunca vira centro do mapa", async () => {
    renderPicker({ initialLat: 999, initialLng: -38.5 });
    await flushMapLoad();

    expect(screen.getByRole("alert").textContent).toMatch(
      /coordenada inicial é inválida/i,
    );
    expect(mocks.maps[0]?.options.center[1]).not.toBe(999);
    const confirm = screen.getByRole("button", { name: /Confirmar ponto/ });
    expect((confirm as HTMLButtonElement).disabled).toBe(true);
  });

  it("ponto inicial comprovado confirma exatamente ele sem ajuste", async () => {
    const { onConfirm } = renderPicker({
      initialLat: -12.97,
      initialLng: -38.5,
    });
    await flushMapLoad();

    const confirm = screen.getByRole("button", { name: /Confirmar ponto/ });
    expect((confirm as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(confirm);
    expect(onConfirm).toHaveBeenCalledWith(-12.97, -38.5);
  });

  it("falha ao carregar o runtime vira alerta com retry, não 'carregando' eterno", async () => {
    mocks.loadRuntime.mockRejectedValueOnce(new Error("chunk failed"));
    renderPicker({ initialLat: -12.97, initialLng: -38.5 });
    await flushMapLoad();

    expect(screen.getByRole("alert").textContent).toMatch(
      /Não foi possível carregar o mapa/,
    );
    expect(screen.queryByText(/Carregando mapa/)).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /Tentar novamente/ }));
    await flushMapLoad();

    expect(screen.queryByRole("alert")).toBeNull();
    const confirm = screen.getByRole("button", { name: /Confirmar ponto/ });
    expect((confirm as HTMLButtonElement).disabled).toBe(false);
  });

  it("erro de geolocalização é exibido em vez de silêncio", async () => {
    mocks.geo.error = "Permissão de localização negada.";
    renderPicker({ initialLat: -12.97, initialLng: -38.5 });
    await flushMapLoad();

    expect(screen.getByRole("alert").textContent).toMatch(
      /Permissão de localização negada/,
    );
  });

  it("somente leitura sem ponto comprovado não exibe pin nem finge localização", async () => {
    renderPicker({ readOnly: true });
    await flushMapLoad();

    expect(screen.getByRole("status").textContent).toMatch(
      /Ponto ainda não confirmado/,
    );
    expect(mocks.markers).toHaveLength(0);
  });
});
