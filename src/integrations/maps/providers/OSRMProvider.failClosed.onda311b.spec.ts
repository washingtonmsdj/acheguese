import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { OSRMProvider } from "./OSRMProvider";

const fetchMock = vi.fn();
const json = (body: unknown) =>
  new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
  });

const ORIGEM = { latitude: -12.9, longitude: -38.5 };
const DESTINO = { latitude: -12.8, longitude: -38.4 };
const rota = (patch: Record<string, unknown> = {}) => ({
  code: "Ok",
  routes: [
    {
      distance: 1500,
      duration: 300,
      geometry: { coordinates: [[-38.5, -12.9], [-38.4, -12.8]] },
      legs: [
        {
          distance: 1500,
          duration: 300,
          steps: [
            {
              distance: 1500,
              duration: 300,
              name: "Rua Teste",
              maneuver: { type: "depart" },
              geometry: { coordinates: [[-38.5, -12.9], [-38.4, -12.8]] },
            },
          ],
        },
      ],
      ...patch,
    },
  ],
});
const pedirRota = () =>
  new OSRMProvider().calculateRoute({
    origin: ORIGEM,
    destination: DESTINO,
    options: { profile: "car" },
  });

describe("OSRMProvider fail-closed (onda 311B)", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
  });
  afterEach(() => vi.unstubAllGlobals());

  it("rota válida segue passando com bounds finitos", async () => {
    fetchMock.mockResolvedValue(json(rota()));
    const r = await pedirRota();
    expect(r.primaryRoute.distanceMeters).toBe(1500);
    expect(r.primaryRoute.bounds).toEqual([-38.5, -12.9, -38.4, -12.8]);
  });

  it.each([
    ["routes vazio", { code: "Ok", routes: [] }],
    ["distância negativa", rota({ distance: -5 })],
    ["duração string", rota({ duration: "300" })],
    ["geometria fora do WGS84", rota({ geometry: { coordinates: [[-38.5, 999]] } })],
    ["geometria vazia (bounds infinitos)", rota({ geometry: { coordinates: [] } })],
    ["legs vazio", rota({ legs: [] })],
    [
      "step com geometria inválida",
      rota({
        legs: [
          {
            distance: 1,
            duration: 60,
            steps: [{ distance: 1, duration: 60, geometry: { coordinates: [["x", 0]] } }],
          },
        ],
      }),
    ],
  ])("rejeita %s em vez de apresentar rota", async (_nome, payload) => {
    fetchMock.mockResolvedValue(json(payload));
    await expect(pedirRota()).rejects.toThrow(/Falha ao calcular rota/);
  });

  it("ETA sem rotas ou com medida inválida é erro, não 0/NaN", async () => {
    const eta = () =>
      new OSRMProvider().calculateETA({ origin: ORIGEM, destination: DESTINO, profile: "car" });
    fetchMock.mockResolvedValue(json({ code: "Ok", routes: [] }));
    await expect(eta()).rejects.toThrow(/Falha ao calcular ETA/);
    fetchMock.mockResolvedValue(json(rota({ duration: -1 })));
    await expect(eta()).rejects.toThrow(/Falha ao calcular ETA/);
  });

  it("matriz pede annotations e devolve distância real; null vira not_found", async () => {
    fetchMock.mockResolvedValue(
      json({ code: "Ok", durations: [[300, null]], distances: [[1500, null]] }),
    );
    const r = await new OSRMProvider().calculateDistanceMatrix({
      origins: [ORIGEM],
      destinations: [DESTINO, ORIGEM],
      profile: "car",
    });
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain("annotations=distance%2Cduration");
    expect(r.matrix[0][0]).toEqual({ distanceMeters: 1500, durationSeconds: 300, status: "ok" });
    expect(r.matrix[0][1].status).toBe("not_found");
  });

  it.each([
    ["sem distances (0 m falso)", { code: "Ok", durations: [[300]] }],
    ["dimensão divergente", { code: "Ok", durations: [[300, 1]], distances: [[1, 2]] }],
    ["distância null com duração ok", { code: "Ok", durations: [[300]], distances: [[null]] }],
    ["duração negativa ok", { code: "Ok", durations: [[-3]], distances: [[10]] }],
  ])("matriz rejeita %s", async (_nome, payload) => {
    fetchMock.mockResolvedValue(json(payload));
    await expect(
      new OSRMProvider().calculateDistanceMatrix({
        origins: [ORIGEM],
        destinations: [DESTINO],
        profile: "car",
      }),
    ).rejects.toThrow(/Falha ao calcular matriz/);
  });

  it("perfil/coordenada inválidos nem chamam o servidor", async () => {
    await expect(
      new OSRMProvider().calculateRoute({
        origin: { latitude: 999, longitude: 0 },
        destination: DESTINO,
        options: { profile: "car" },
      }),
    ).rejects.toThrow(/Falha ao calcular rota/);
    await expect(
      new OSRMProvider().calculateETA({
        origin: ORIGEM,
        destination: DESTINO,
        profile: "truck" as never,
      }),
    ).rejects.toThrow(/Falha ao calcular ETA/);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
