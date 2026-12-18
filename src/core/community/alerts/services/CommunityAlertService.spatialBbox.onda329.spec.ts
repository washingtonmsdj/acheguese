import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 329B — alertas no mapa: getBySpatialRadius buscava os alertas
// mais recentes (janela 3x o limite) de todo o território e só então
// filtrava a distância no cliente. Alertas recentes longe do centro
// ocupavam a janela inteira e um alerta ativo dentro do raio, um pouco
// mais antigo, sumia — o mapa afirmava região sem alerta havendo
// alerta no raio. A caixa delimitadora do raio tem de ir na consulta,
// antes do limit; o filtro fino de distância continua no cliente
// (cantos da caixa ficam fora do círculo).

type Call = { method: string; args: unknown[] };
const calls: Call[] = [];
let rows: unknown[] = [];

function makeRow(overrides: Record<string, unknown> = {}) {
  return {
    id: "alert-1",
    profile_id: "profile-1",
    type: "risco_na_via",
    status: "ativo",
    location_id: "loc-1",
    latitude: -12.97,
    longitude: -38.5,
    neighborhood_display: "Centro",
    city: "Salvador",
    title: "Risco na via",
    description: "Risco na via principal do bairro",
    report_count: 0,
    edit_count: 0,
    created_at: "2026-12-18T00:00:00.000Z",
    updated_at: "2026-12-18T00:00:00.000Z",
    removed_at: null,
    ...overrides,
  };
}

function makeBuilder() {
  const builder: Record<string, unknown> = {};
  for (const method of [
    "select",
    "order",
    "limit",
    "eq",
    "in",
    "is",
    "not",
    "gte",
    "lte",
  ]) {
    builder[method] = (...args: unknown[]) => {
      calls.push({ method, args });
      return builder;
    };
  }
  builder.then = (
    resolve: (value: { data: unknown[]; error: null }) => void,
  ) => resolve({ data: rows, error: null });
  return builder;
}

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: () => makeBuilder() },
}));

vi.mock("@/core/community/services/CommunityRpcService", () => ({
  CommunityRpcService: { createAlert: vi.fn() },
}));

vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

import { communityAlertService } from "./CommunityAlertService";

function argsOf(method: string): unknown[][] {
  return calls.filter((c) => c.method === method).map((c) => c.args);
}

describe("CommunityAlertService.getBySpatialRadius — caixa do raio na consulta (onda 329B)", () => {
  beforeEach(() => {
    calls.length = 0;
    rows = [makeRow()];
  });

  it("filtra latitude/longitude pela caixa do raio antes do limit", async () => {
    const alerts = await communityAlertService.getBySpatialRadius(
      [-12.97, -38.5],
      5_000,
      { limit: 10 },
    );

    expect(alerts).toHaveLength(1);
    const latDelta = 5_000 / 111_194.93;
    const lngDelta = latDelta / Math.cos((-12.97 * Math.PI) / 180);
    expect(argsOf("gte")).toContainEqual([
      "latitude",
      expect.closeTo(-12.97 - latDelta, 6),
    ]);
    expect(argsOf("lte")).toContainEqual([
      "latitude",
      expect.closeTo(-12.97 + latDelta, 6),
    ]);
    expect(argsOf("gte")).toContainEqual([
      "longitude",
      expect.closeTo(-38.5 - lngDelta, 6),
    ]);
    expect(argsOf("lte")).toContainEqual([
      "longitude",
      expect.closeTo(-38.5 + lngDelta, 6),
    ]);
    // A caixa entra na consulta: a janela do limit só é ocupada por
    // alertas dentro (ou nos cantos) do raio pedido.
    const limitIndex = calls.findIndex((c) => c.method === "limit");
    const lastBoxIndex = calls.reduce(
      (acc, c, i) => (c.method === "gte" || c.method === "lte" ? i : acc),
      -1,
    );
    expect(lastBoxIndex).toBeGreaterThanOrEqual(0);
    expect(lastBoxIndex).toBeLessThan(limitIndex);
  });

  it("canto da caixa fora do círculo continua fora (filtro fino de distância)", async () => {
    // Canto nordeste da caixa de 5 km: dentro da caixa, a ~7 km do centro.
    const latDelta = 5_000 / 111_194.93;
    const lngDelta = latDelta / Math.cos((-12.97 * Math.PI) / 180);
    rows = [
      makeRow({
        latitude: -12.97 + latDelta * 0.99,
        longitude: -38.5 + lngDelta * 0.99,
      }),
    ];

    const alerts = await communityAlertService.getBySpatialRadius(
      [-12.97, -38.5],
      5_000,
      { limit: 10 },
    );

    expect(alerts).toHaveLength(0);
  });

  it("caixa cruzando o antimeridiano não inventa filtro de longitude quebrado", async () => {
    rows = [makeRow({ latitude: -12.97, longitude: 179.99 })];

    const alerts = await communityAlertService.getBySpatialRadius(
      [-12.97, 179.99],
      5_000,
      { limit: 10 },
    );

    expect(alerts).toHaveLength(1);
    // Sem gte/lte de longitude (a caixa passaria de 180 e esconderia
    // alertas do outro lado); latitude continua filtrada e a
    // distância fina decide no cliente.
    expect(argsOf("gte").map(([col]) => col)).toEqual(["latitude"]);
    expect(argsOf("lte").map(([col]) => col)).toEqual(["latitude"]);
  });
});
