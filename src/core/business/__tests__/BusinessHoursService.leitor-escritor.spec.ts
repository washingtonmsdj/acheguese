import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 19 (Gastronomia B): BusinessHoursService declara ser o SSOT de
// horarios, mas o escritor aceitava qualquer shape (dia fora de 0-6,
// hora impossivel, abre==fecha aberto, excecao aberta sem horario,
// data inexistente, lote vazio/duplicado) e o leitor truncava
// excecoes/temporariamente-fechados no teto do PostgREST, tratava
// `until` invalido como expirado (fail-open) e erro sem `message`
// virava `error: undefined` (falsy = sucesso para os hooks).
// Config parcial tambem resetava os campos omitidos para o default.

type Call = {
  table: string;
  upsert?: unknown;
  range?: [number, number];
  inValues?: unknown[];
};

const state = vi.hoisted(() => ({
  calls: [] as Call[],
  rows: [] as unknown[],
  allRows: null as unknown[] | null,
  error: null as unknown,
  pageErrorFrom: null as number | null,
  single: { data: { id: "row-1" } as unknown, error: null as unknown },
  rpc: { data: true as unknown, error: null as unknown },
}));

function makeBuilder(table: string) {
  const call: Call = { table };
  state.calls.push(call);
  const b: Record<string, unknown> = {};
  for (const m of ["select", "eq", "order", "delete"]) {
    b[m] = vi.fn(() => b);
  }
  b.in = vi.fn((_col: string, values: unknown[]) => {
    call.inValues = values;
    return b;
  });
  b.range = vi.fn((from: number, to: number) => {
    call.range = [from, to];
    return b;
  });
  b.upsert = vi.fn((values: unknown) => {
    call.upsert = values;
    return b;
  });
  b.single = vi.fn(() => Promise.resolve(state.single));
  b.maybeSingle = vi.fn(() => Promise.resolve(state.single));
  b.then = (
    res: (v: { data: unknown; error: unknown }) => unknown,
    rej?: (e: unknown) => unknown,
  ) => {
    let result: { data: unknown; error: unknown };
    if (state.pageErrorFrom !== null && call.range && call.range[0] >= state.pageErrorFrom) {
      result = { data: null, error: { message: "page boom" } };
    } else if (state.error) {
      result = { data: null, error: state.error };
    } else if (state.allRows && call.range) {
      result = { data: state.allRows.slice(call.range[0], call.range[1] + 1), error: null };
    } else {
      result = { data: state.rows, error: null };
    }
    return Promise.resolve(result).then(res, rej);
  };
  return b;
}

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: vi.fn((table: string) => makeBuilder(table)),
    rpc: vi.fn(async () => state.rpc),
  },
}));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

import { BusinessHoursService } from "@/core/business/BusinessHoursService";

const upserts = () => state.calls.filter((c) => c.upsert !== undefined);

beforeEach(() => {
  state.calls = [];
  state.rows = [];
  state.allRows = null;
  state.error = null;
  state.pageErrorFrom = null;
  state.single = { data: { id: "row-1" }, error: null };
  state.rpc = { data: true, error: null };
});

describe("escritor: shape canonico na porta do SSOT", () => {
  it.each([
    ["dia fora de 0-6", { day_of_week: 7, opens_at: "08:00", closes_at: "18:00" }],
    ["dia nao-inteiro", { day_of_week: 1.5, opens_at: "08:00", closes_at: "18:00" }],
    ["hora impossivel", { day_of_week: 1, opens_at: "25:00", closes_at: "18:00" }],
    ["hora nao-canonica", { day_of_week: 1, opens_at: "8:00", closes_at: "18:00" }],
    ["segundos invalidos", { day_of_week: 1, opens_at: "08:00:99", closes_at: "18:00" }],
    ["abre==fecha aberto (ambiguo)", { day_of_week: 1, opens_at: "08:00", closes_at: "08:00" }],
  ])("setDayHours rejeita %s sem escrever", async (_label, input) => {
    const result = await BusinessHoursService.setDayHours({ business_id: "b-1", ...input });
    expect(result.data).toBeNull();
    expect(result.error).toBeTruthy();
    expect(upserts()).toHaveLength(0);
  });

  it("overnight e aceito e HH:MM:SS do TIME e normalizado p/ HH:MM", async () => {
    const result = await BusinessHoursService.setDayHours({
      business_id: "b-1",
      day_of_week: 5,
      opens_at: "18:00:00",
      closes_at: "02:00:00",
    });
    expect(result.error).toBeNull();
    expect(upserts()[0]?.upsert).toMatchObject({ opens_at: "18:00", closes_at: "02:00" });
  });

  it("dia fechado pode preservar os horarios (is_closed e a autoridade)", async () => {
    const result = await BusinessHoursService.setDayHours({
      business_id: "b-1",
      day_of_week: 0,
      opens_at: "08:00",
      closes_at: "08:00",
      is_closed: true,
    });
    expect(result.error).toBeNull();
    expect(upserts()).toHaveLength(1);
  });

  it("setBulkHours vazio ou com dia duplicado nao finge sucesso", async () => {
    const empty = await BusinessHoursService.setBulkHours("b-1", []);
    expect(empty.error).toBeTruthy();
    const dup = await BusinessHoursService.setBulkHours("b-1", [
      { day_of_week: 1, opens_at: "08:00", closes_at: "18:00", is_closed: false },
      { day_of_week: 1, opens_at: "09:00", closes_at: "19:00", is_closed: false },
    ]);
    expect(dup.error).toBeTruthy();
    expect(upserts()).toHaveLength(0);
  });

  it("setBulkHours confirma as linhas afetadas (parcial = erro)", async () => {
    state.rows = [{ day_of_week: 1 }];
    const result = await BusinessHoursService.setBulkHours("b-1", [
      { day_of_week: 1, opens_at: "08:00", closes_at: "18:00", is_closed: false },
      { day_of_week: 2, opens_at: "08:00", closes_at: "18:00", is_closed: false },
    ]);
    expect(result.data).toBeNull();
    expect(result.error).toBeTruthy();
  });

  it.each([
    ["data inexistente", { date: "2026-02-31", opens_at: "08:00", closes_at: "12:00", is_closed: false }],
    ["data fora do ISO", { date: "31/12/2026", opens_at: "08:00", closes_at: "12:00", is_closed: false }],
    ["aberta sem horario", { date: "2026-12-25", is_closed: false }],
    ["aberta so com abertura", { date: "2026-12-25", opens_at: "08:00", is_closed: false }],
    ["abre==fecha aberta", { date: "2026-12-25", opens_at: "08:00", closes_at: "08:00", is_closed: false }],
  ])("setException rejeita %s sem escrever", async (_label, input) => {
    const result = await BusinessHoursService.setException({ business_id: "b-1", ...input });
    expect(result.data).toBeNull();
    expect(result.error).toBeTruthy();
    expect(upserts()).toHaveLength(0);
  });

  it("excecao fechada normaliza horarios para null; overnight aberto passa", async () => {
    const closed = await BusinessHoursService.setException({
      business_id: "b-1",
      date: "2026-12-25",
      opens_at: "08:00",
      closes_at: "18:00",
      is_closed: true,
    });
    expect(closed.error).toBeNull();
    expect(upserts()[0]?.upsert).toMatchObject({ opens_at: null, closes_at: null });

    const overnight = await BusinessHoursService.setException({
      business_id: "b-1",
      date: "2026-12-31",
      opens_at: "18:00",
      closes_at: "02:00",
      is_closed: false,
    });
    expect(overnight.error).toBeNull();
  });

  it("config parcial nao reseta campos omitidos; null explicito e preservado", async () => {
    const partial = await BusinessHoursService.setOperationConfig({
      business_id: "b-1",
      accepts_delivery: true,
    });
    expect(partial.error).toBeNull();
    expect(upserts()[0]?.upsert).toEqual({ business_id: "b-1", accepts_delivery: true });

    await BusinessHoursService.setOperationConfig({
      business_id: "b-1",
      advance_order_hours: null,
      temporarily_closed_until: null,
    });
    expect(upserts()[1]?.upsert).toEqual({
      business_id: "b-1",
      advance_order_hours: null,
      temporarily_closed_until: null,
    });
  });

  it.each([
    ["preparo negativo", { preparation_time_min: -5 }],
    ["antecedencia negativa", { advance_order_hours: -1 }],
    ["until invalido", { temporarily_closed_until: "amanha" }],
  ])("setOperationConfig rejeita %s sem escrever", async (_label, input) => {
    const result = await BusinessHoursService.setOperationConfig({ business_id: "b-1", ...input });
    expect(result.error).toBeTruthy();
    expect(upserts()).toHaveLength(0);
  });
});

describe("leitor: sem truncamento silencioso nem fail-open", () => {
  it("listExceptions pagina alem do teto de 1000", async () => {
    state.allRows = Array.from({ length: 1001 }, (_, i) => ({ id: `e-${i}` }));
    const result = await BusinessHoursService.listExceptions("b-1");
    expect(result.error).toBeNull();
    expect(result.data).toHaveLength(1001);
    expect(state.calls.filter((c) => c.range)).toHaveLength(2);
  });

  it("erro na 2a pagina de excecoes e erro total, nao lista parcial", async () => {
    state.allRows = Array.from({ length: 1001 }, (_, i) => ({ id: `e-${i}` }));
    state.pageErrorFrom = 1000;
    const result = await BusinessHoursService.listExceptions("b-1");
    expect(result.data).toBeNull();
    expect(result.error).toBeTruthy();
  });

  it("temporariamente fechados: ids fatiados, until invalido nao reabre", async () => {
    const ids = Array.from({ length: 250 }, (_, i) => `b-${i}`);
    state.rows = [
      { business_id: "b-1", is_temporarily_closed: true, temporarily_closed_until: "nao-e-data" },
      { business_id: "b-2", is_temporarily_closed: true, temporarily_closed_until: "2000-01-01T00:00:00Z" },
      { business_id: "b-3", is_temporarily_closed: true, temporarily_closed_until: null },
    ];
    const result = await BusinessHoursService.listTemporarilyClosedBusinessIds([...ids, "b-1"]);
    expect(result.error).toBeNull();
    expect(result.data).toEqual(["b-1", "b-3"]);
    const inCalls = state.calls.filter((c) => c.inValues);
    expect(inCalls.length).toBeGreaterThan(1);
    expect(inCalls.every((c) => (c.inValues?.length ?? 0) <= 100)).toBe(true);
  });

  it("erro sem message nao vira error undefined (sucesso falso)", async () => {
    state.error = {};
    const result = await BusinessHoursService.listHours("b-1");
    expect(result.data).toBeNull();
    expect(typeof result.error).toBe("string");
    expect(result.error).toBeTruthy();
  });

  it("RPC sem dado e sem erro e desconhecido, nao 'fechado'", async () => {
    state.rpc = { data: null, error: null };
    const open = await BusinessHoursService.isOpenNow("b-1");
    expect(open.data).toBeNull();
    expect(open.error).toBeTruthy();
    const status = await BusinessHoursService.getStatus("b-1");
    expect(status.data).toBeNull();
    expect(status.error).toBeTruthy();
  });
});
