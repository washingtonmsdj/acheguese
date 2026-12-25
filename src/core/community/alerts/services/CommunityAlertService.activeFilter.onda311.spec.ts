import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 311B — alertas: o filtro "ativo" era só no cliente, depois de
// buscar 3x o limite. Com muitos alertas encerrados/removidos recentes,
// o alerta ativo mais antigo ficava fora da janela buscada e o feed
// afirmava "Nenhum alerta ativo nesta região" havendo alerta ativo.
// O status canônico no banco é "ativo" (mesmo filtro do admin:
// AdminCommunityAlertsService .in("status", ["ativo"])); removido é
// removed_at não-nulo. Os dois filtros têm de ir na consulta, antes
// do limit — erro/vazio continuam como estão (283B).

type Call = { method: string; args: unknown[] };
const calls: Call[] = [];

const ROW = {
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
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
  removed_at: null,
};

function makeBuilder() {
  const builder: Record<string, unknown> = {};
  for (const method of ["select", "order", "limit", "eq", "in", "is", "not", "gte", "lte"]) {
    builder[method] = (...args: unknown[]) => {
      calls.push({ method, args });
      return builder;
    };
  }
  builder.then = (
    resolve: (value: { data: unknown[]; error: null }) => void,
  ) => resolve({ data: [ROW], error: null });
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

describe("CommunityAlertService — filtro ativo na consulta (onda 311B)", () => {
  beforeEach(() => {
    calls.length = 0;
  });

  it("getAlerts filtra status ativo e não-removido no servidor, limit exato", async () => {
    const alerts = await communityAlertService.getAlerts({ limit: 10 });

    expect(alerts).toHaveLength(1);
    expect(argsOf("eq")).toContainEqual(["status", "ativo"]);
    expect(argsOf("is")).toContainEqual(["removed_at", null]);
    // Sem o multiplicador 3x: a janela é só de ativos, então o limit
    // pedido é o limit da consulta.
    expect(argsOf("limit")).toEqual([[10]]);
  });

  it("getAlerts limita o limit pedido a uma janela sã", async () => {
    await communityAlertService.getAlerts({ limit: 100_000 });
    expect(argsOf("limit")).toEqual([[100]]);

    calls.length = 0;
    await communityAlertService.getAlerts({ limit: 0 });
    expect(argsOf("limit")).toEqual([[1]]);
  });

  it("getBySpatialRadius também filtra ativo/não-removido no servidor", async () => {
    const alerts = await communityAlertService.getBySpatialRadius(
      [-12.97, -38.5],
      5_000,
      { limit: 10 },
    );

    expect(alerts).toHaveLength(1);
    expect(argsOf("eq")).toContainEqual(["status", "ativo"]);
    expect(argsOf("is")).toContainEqual(["removed_at", null]);
  });
});
