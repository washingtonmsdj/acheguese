import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 304B (Mobilidade-2, admin/pontos de embarque): a leitura
// afirmava fato a partir de falha e a escrita afirmava sucesso sem
// prova. Payload null virava [] ("nenhum ponto"), Boolean("false")
// virava true, Number("lixo") virava NaN exibido como coordenada/
// capacidade, create nao conferia linha inserida e update vazio
// resolvia como se tivesse atualizado.

type Row = Record<string, unknown>;
type Result = { data: unknown; error: unknown };

const state = vi.hoisted(() => ({
  pages: [] as Result[],
  writeResult: { data: [{ id: "p1" }], error: null } as Result,
  writes: [] as Array<{ op: string; payload: unknown }>,
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: vi.fn(() => {
      let op = "select";
      const b: Record<string, unknown> = {};
      for (const m of ["select", "eq", "order", "range"]) {
        b[m] = vi.fn(() => b);
      }
      b.insert = vi.fn((payload: unknown) => {
        op = "insert";
        state.writes.push({ op, payload });
        return b;
      });
      b.update = vi.fn((payload: unknown) => {
        op = "update";
        state.writes.push({ op, payload });
        return b;
      });
      b.delete = vi.fn(() => {
        op = "delete";
        state.writes.push({ op, payload: null });
        return b;
      });
      b.then = (resolve: (v: Result) => unknown) =>
        Promise.resolve(
          op === "select"
            ? (state.pages.shift() ?? { data: [], error: null })
            : state.writeResult,
        ).then(resolve);
      return b;
    }),
  },
}));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

import { adminPickupPointsService } from "../AdminPickupPointsService";
import type { CreatePickupPointInput } from "../AdminPickupPointsService";

function row(overrides: Row = {}): Row {
  return {
    id: "p1",
    location_id: "loc-a",
    name: "Ponto Central",
    description: null,
    address: "Rua X, 10",
    latitude: "-12.97",
    longitude: -38.5,
    type: "bus_stop",
    capacity: "10",
    has_shelter: true,
    has_bench: false,
    has_lighting: false,
    accessibility: true,
    active: true,
    photo_url: null,
    notes: null,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
    location: { name: "Local A" },
    ...overrides,
  };
}

const input: CreatePickupPointInput = {
  location_id: "loc-a",
  name: " Ponto Central ",
  address: " Rua X, 10 ",
  latitude: -12.97,
  longitude: -38.5,
  type: "bus_stop",
  capacity: 10,
  has_shelter: true,
  has_bench: false,
  has_lighting: false,
  accessibility: true,
  active: true,
};

beforeEach(() => {
  state.pages = [];
  state.writeResult = { data: [{ id: "p1" }], error: null };
  state.writes = [];
});

describe("AdminPickupPointsService — honestidade (304B)", () => {
  it("payload null sem erro lanca, nao vira lista vazia", async () => {
    state.pages = [{ data: null, error: null }];
    await expect(adminPickupPointsService.getAllPickupPoints()).rejects.toThrow(
      /sem lista|fora do contrato/,
    );
  });

  it("payload nao-lista e null na 2a pagina lancam sem parcial", async () => {
    state.pages = [{ data: { id: "p1" }, error: null }];
    await expect(adminPickupPointsService.getAllPickupPoints()).rejects.toThrow();

    const full = Array.from({ length: 1000 }, (_, i) =>
      row({ id: `p${i}` }),
    );
    state.pages = [
      { data: full, error: null },
      { data: null, error: null },
    ];
    await expect(adminPickupPointsService.getAllPickupPoints()).rejects.toThrow();
  });

  it("vazio comprovado continua [] e numericos em string sao aceitos", async () => {
    state.pages = [{ data: [], error: null }];
    await expect(adminPickupPointsService.getAllPickupPoints()).resolves.toEqual([]);

    state.pages = [{ data: [row()], error: null }];
    const [point] = await adminPickupPointsService.getAllPickupPoints();
    expect(point.latitude).toBe(-12.97);
    expect(point.capacity).toBe(10);
    expect(point.location_name).toBe("Local A");
  });

  it.each([
    ["active string 'false'", { active: "false" }],
    ["has_shelter null", { has_shelter: null }],
    ["latitude lixo", { latitude: "lixo" }],
    ["latitude fora do dominio", { latitude: 91 }],
    ["longitude vazia", { longitude: "" }],
    ["capacity fracionaria", { capacity: 1.5 }],
    ["capacity negativa", { capacity: -1 }],
    ["name vazio", { name: "  " }],
    ["id ausente", { id: null }],
    ["created_at invalido", { created_at: "ontem" }],
    ["description nao-texto", { description: 42 }],
    ["location malformada", { location: "Local A" }],
  ])("linha malformada lanca: %s", async (_label, overrides) => {
    state.pages = [{ data: [row(overrides)], error: null }];
    await expect(adminPickupPointsService.getAllPickupPoints()).rejects.toThrow(
      /fora do contrato/,
    );
  });

  it("create sem linha inserida comprovada lanca (sem sucesso falso)", async () => {
    state.writeResult = { data: [], error: null };
    await expect(adminPickupPointsService.createPickupPoint(input)).rejects.toThrow(
      /sem permissao|nao comprovad/,
    );
    state.writeResult = { data: null, error: null };
    await expect(adminPickupPointsService.createPickupPoint(input)).rejects.toThrow();
  });

  it("create valido resolve e apara textos", async () => {
    await expect(adminPickupPointsService.createPickupPoint(input)).resolves.toBeUndefined();
    expect(state.writes[0].payload).toMatchObject({
      name: "Ponto Central",
      address: "Rua X, 10",
    });
  });

  it.each([
    ["latitude NaN", { latitude: Number.NaN }],
    ["longitude fora do dominio", { longitude: 181 }],
    ["capacity fracionaria", { capacity: 2.5 }],
    ["name vazio", { name: " " }],
    ["location_id vazio", { location_id: "" }],
    ["active nao-booleano", { active: "false" as never }],
  ])("create invalido nem chega ao banco: %s", async (_label, overrides) => {
    await expect(
      adminPickupPointsService.createPickupPoint({ ...input, ...overrides }),
    ).rejects.toThrow(/invalido|fora do contrato/);
    expect(state.writes).toEqual([]);
  });

  it("update vazio lanca em vez de sucesso falso; update invalido nao grava", async () => {
    await expect(adminPickupPointsService.updatePickupPoint("p1", {})).rejects.toThrow(
      /vazio|nenhum/,
    );
    await expect(
      adminPickupPointsService.updatePickupPoint("p1", { capacity: -3 }),
    ).rejects.toThrow();
    await expect(
      adminPickupPointsService.updatePickupPoint(" ", { name: "X" }),
    ).rejects.toThrow();
    expect(state.writes).toEqual([]);
  });

  it("update/delete com linha de outro id nao comprovam sucesso", async () => {
    state.writeResult = { data: [{ id: "outro" }], error: null };
    await expect(
      adminPickupPointsService.updatePickupPoint("p1", { name: "Novo" }),
    ).rejects.toThrow(/sem permissao|nao comprovad/);
    await expect(adminPickupPointsService.deletePickupPoint("p1")).rejects.toThrow(
      /sem permissao|nao comprovad/,
    );
  });
});
