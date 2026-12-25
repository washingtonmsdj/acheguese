import { describe, expect, it } from "vitest";
import {
  MAP_DEFAULT_BOUNDS,
  MAP_DEFAULT_CENTER_LNGLAT,
  MAP_DEFAULT_COORDINATES,
  MAP_DEFAULT_LOCATION,
  MAP_DEFAULT_ZOOM,
  resolveMapDefaults,
} from "./mapDefaults";

const FALLBACK = { latitude: -14.235, longitude: -51.9253 };

describe("resolveMapDefaults fail-closed (onda 336B)", () => {
  it("preserva o caminho válido configurado", () => {
    const resolved = resolveMapDefaults({
      VITE_DEFAULT_MAP_LATITUDE: " -12.9714 ",
      VITE_DEFAULT_MAP_LONGITUDE: "-38.5014",
      VITE_DEFAULT_MAP_BOUNDS_DELTA: "0.2",
      VITE_DEFAULT_MAP_ZOOM: "14",
      VITE_DEFAULT_MAP_CITY: " Salvador ",
      VITE_DEFAULT_MAP_REGION: " ba ",
      VITE_DEFAULT_MAP_COUNTRY: " Brasil ",
    });
    expect(resolved.coordinates).toEqual({ latitude: -12.9714, longitude: -38.5014 });
    expect(resolved.centerLngLat).toEqual([-38.5014, -12.9714]);
    expect(resolved.bounds[0]).toBeCloseTo(-38.7014);
    expect(resolved.bounds[1]).toBeCloseTo(-13.1714);
    expect(resolved.bounds[2]).toBeCloseTo(-38.3014);
    expect(resolved.bounds[3]).toBeCloseTo(-12.7714);
    expect(resolved.zoom).toBe(14);
    expect(resolved.location).toEqual({ city: "Salvador", region: "BA", country: "Brasil" });
  });

  it.each([
    ["latitude fora do WGS84", { VITE_DEFAULT_MAP_LATITUDE: "999", VITE_DEFAULT_MAP_LONGITUDE: "-38.5" }],
    ["longitude fora do WGS84", { VITE_DEFAULT_MAP_LATITUDE: "-12.9", VITE_DEFAULT_MAP_LONGITUDE: "-999" }],
    ["sentinela 0,0", { VITE_DEFAULT_MAP_LATITUDE: "0", VITE_DEFAULT_MAP_LONGITUDE: "0" }],
    ["em branco (Number(' ') === 0)", { VITE_DEFAULT_MAP_LATITUDE: " ", VITE_DEFAULT_MAP_LONGITUDE: " " }],
    ["NaN textual", { VITE_DEFAULT_MAP_LATITUDE: "NaN", VITE_DEFAULT_MAP_LONGITUDE: "-38.5" }],
    ["hexadecimal", { VITE_DEFAULT_MAP_LATITUDE: "0x10", VITE_DEFAULT_MAP_LONGITUDE: "-38.5" }],
    ["só latitude (par incompleto)", { VITE_DEFAULT_MAP_LATITUDE: "-12.9714" }],
    ["só longitude (par incompleto)", { VITE_DEFAULT_MAP_LONGITUDE: "-38.5014" }],
  ])("centro não provado (%s) volta ao par padrão, sem misturar eixos", (_label, env) => {
    const resolved = resolveMapDefaults(env);
    expect(resolved.coordinates).toEqual(FALLBACK);
    expect(resolved.centerLngLat).toEqual([FALLBACK.longitude, FALLBACK.latitude]);
  });

  it.each(["-0.15", "0", "999", " ", "abc"])(
    "boundsDelta inválido (%s) não inverte nem estoura os bounds",
    (delta) => {
      const resolved = resolveMapDefaults({ VITE_DEFAULT_MAP_BOUNDS_DELTA: delta });
      expect(resolved.bounds[0]).toBeLessThan(resolved.bounds[2]);
      expect(resolved.bounds[1]).toBeLessThan(resolved.bounds[3]);
      expect(resolved.bounds[0]).toBeGreaterThanOrEqual(-180);
      expect(resolved.bounds[1]).toBeGreaterThanOrEqual(-90);
      expect(resolved.bounds[2]).toBeLessThanOrEqual(180);
      expect(resolved.bounds[3]).toBeLessThanOrEqual(90);
    },
  );

  it("bounds são clampados ao WGS84 perto da borda do mundo", () => {
    const resolved = resolveMapDefaults({
      VITE_DEFAULT_MAP_LATITUDE: "89.9",
      VITE_DEFAULT_MAP_LONGITUDE: "179.9",
      VITE_DEFAULT_MAP_BOUNDS_DELTA: "1",
    });
    expect(resolved.bounds).toEqual([178.9, 88.9, 180, 90]);
  });

  it.each(["999", "-1", " ", "abc"])("zoom inválido (%s) volta ao padrão", (zoom) => {
    expect(resolveMapDefaults({ VITE_DEFAULT_MAP_ZOOM: zoom }).zoom).toBe(13);
  });

  it("rótulos em branco/sentinela não afirmam território vazio", () => {
    const resolved = resolveMapDefaults({
      VITE_DEFAULT_MAP_CITY: "  ",
      VITE_DEFAULT_MAP_REGION: "undefined",
      VITE_DEFAULT_MAP_COUNTRY: "null",
      VITE_LAUNCH_CITY_NAME: "Salvador",
      VITE_LAUNCH_STATE: "ba",
    });
    expect(resolved.location).toEqual({ city: "Salvador", region: "BA", country: "Brasil" });
  });

  it("resultado e constantes exportadas são congelados (SSOT imutável)", () => {
    const resolved = resolveMapDefaults({});
    expect(Object.isFrozen(resolved)).toBe(true);
    expect(Object.isFrozen(resolved.coordinates)).toBe(true);
    expect(Object.isFrozen(resolved.centerLngLat)).toBe(true);
    expect(Object.isFrozen(resolved.bounds)).toBe(true);
    expect(Object.isFrozen(resolved.location)).toBe(true);
    expect(Object.isFrozen(MAP_DEFAULT_COORDINATES)).toBe(true);
    expect(Object.isFrozen(MAP_DEFAULT_CENTER_LNGLAT)).toBe(true);
    expect(Object.isFrozen(MAP_DEFAULT_BOUNDS)).toBe(true);
    expect(Object.isFrozen(MAP_DEFAULT_LOCATION)).toBe(true);
    expect(MAP_DEFAULT_ZOOM).toBeGreaterThanOrEqual(0);
    expect(MAP_DEFAULT_ZOOM).toBeLessThanOrEqual(22);
  });
});
