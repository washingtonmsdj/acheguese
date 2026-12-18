import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const geocode = vi.fn();
const reverseGeocode = vi.fn();
const getCurrentLocation = vi.fn();

vi.mock("@/core/maps/services/MapGeocodingAdapter", () => ({
  geocodingService: {
    geocode: (...args: unknown[]) => geocode(...args),
    reverseGeocode: (...args: unknown[]) => reverseGeocode(...args),
    formatCompactAddress: (r: { displayName: string }) => r.displayName,
    extractLocationInfo: (r: { locationId?: string }) => ({
      locationId: r.locationId,
    }),
  },
}));
vi.mock("@/shared/services/GeolocationService", () => ({
  GeolocationService: {
    getCurrentLocation: (...args: unknown[]) => getCurrentLocation(...args),
  },
}));
vi.mock("sonner", () => ({
  toast: { error: vi.fn(), warning: vi.fn(), success: vi.fn() },
}));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), info: vi.fn(), debug: vi.fn(), warn: vi.fn() },
}));

import { useAddressInput } from "./useAddressInput";

const valid = {
  latitude: -12.97,
  longitude: -38.5,
  locationId: "loc-1",
  displayName: "Rua A, Salvador",
};

function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

describe("useAddressInput onda342b", () => {
  beforeEach(() => {
    geocode.mockReset();
    reverseGeocode.mockReset();
    getCurrentLocation.mockReset();
  });

  it("geocode válido valida e notifica", async () => {
    geocode.mockResolvedValue([valid]);
    const onValidated = vi.fn();
    const { result } = renderHook(() => useAddressInput({ onValidated }));
    act(() => result.current.setText("Rua A"));
    let out: unknown;
    await act(async () => {
      out = await result.current.geocode();
    });
    expect(out).toMatchObject({ locationId: "loc-1" });
    expect(result.current.isValid).toBe(true);
    expect(onValidated).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["lat 999", { ...valid, latitude: 999 }],
    ["lng NaN", { ...valid, longitude: Number.NaN }],
    ["0,0", { ...valid, latitude: 0, longitude: 0 }],
    ["locationId em branco", { ...valid, locationId: "   " }],
    ["displayName em branco", { ...valid, displayName: "  " }],
  ])("geocode fora do contrato (%s) não valida", async (_label, match) => {
    geocode.mockResolvedValue([match]);
    const onValidated = vi.fn();
    const { result } = renderHook(() => useAddressInput({ onValidated }));
    act(() => result.current.setText("Rua A"));
    let out: unknown = "sentinel";
    await act(async () => {
      out = await result.current.geocode();
    });
    expect(out).toBeNull();
    expect(result.current.isValid).toBe(false);
    expect(result.current.coords).toBeNull();
    expect(onValidated).not.toHaveBeenCalled();
  });

  it("editar durante o geocode vence o resultado tardio", async () => {
    const d = deferred<unknown[]>();
    geocode.mockReturnValue(d.promise);
    const onValidated = vi.fn();
    const { result } = renderHook(() => useAddressInput({ onValidated }));
    act(() => result.current.setText("Rua A"));
    let pending!: Promise<unknown>;
    act(() => {
      pending = result.current.geocode();
    });
    act(() => result.current.setText("Rua B, outro lugar"));
    await act(async () => {
      d.resolve([valid]);
      await pending;
    });
    expect(result.current.text).toBe("Rua B, outro lugar");
    expect(result.current.isValid).toBe(false);
    expect(onValidated).not.toHaveBeenCalled();
  });

  it("clear durante o GPS vence o resultado tardio", async () => {
    const d = deferred<unknown>();
    getCurrentLocation.mockReturnValue(d.promise);
    reverseGeocode.mockResolvedValue(valid);
    const onValidated = vi.fn();
    const { result } = renderHook(() => useAddressInput({ onValidated }));
    let pending!: Promise<void>;
    act(() => {
      pending = result.current.captureGPS();
    });
    act(() => result.current.clear());
    await act(async () => {
      d.resolve({
        coords: { latitude: -12.97, longitude: -38.5, accuracy: 5 },
      });
      await pending;
    });
    expect(result.current.text).toBe("");
    expect(result.current.coords).toBeNull();
    expect(result.current.isValid).toBe(false);
    expect(onValidated).not.toHaveBeenCalled();
  });

  it("GPS com coordenada inválida não vira endereço válido nem hasGPS", async () => {
    getCurrentLocation.mockResolvedValue({
      coords: { latitude: 999, longitude: -38.5, accuracy: 5 },
    });
    reverseGeocode.mockResolvedValue(valid);
    const onValidated = vi.fn();
    const { result } = renderHook(() => useAddressInput({ onValidated }));
    await act(async () => {
      await result.current.captureGPS();
    });
    expect(result.current.isValid).toBe(false);
    expect(result.current.hasGPS).toBe(false);
    expect(onValidated).not.toHaveBeenCalled();
  });

  it("GPS válido fora do território não mantém hasGPS de sucesso", async () => {
    getCurrentLocation.mockResolvedValue({
      coords: { latitude: -12.97, longitude: -38.5, accuracy: 5 },
    });
    reverseGeocode.mockResolvedValue({ ...valid, locationId: "   " });
    const onValidated = vi.fn();
    const { result } = renderHook(() => useAddressInput({ onValidated }));
    await act(async () => {
      await result.current.captureGPS();
    });
    expect(result.current.isValid).toBe(false);
    expect(result.current.hasGPS).toBe(false);
    expect(result.current.locationId).toBe("");
    expect(onValidated).not.toHaveBeenCalled();
  });
});
