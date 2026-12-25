import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  existingConfig: null as Record<string, unknown> | null,
  configReadError: null as { message: string } | null,
  singleResult: { data: null as unknown, error: null as { message: string } | null },
  bulkResult: { data: null as unknown, error: null as { message: string } | null },
  upserts: [] as Array<{ table: string; payload: unknown }>,
}));

vi.mock("@/integrations/supabase", () => {
  class Builder {
    private op: "select" | "upsert" = "select";
    private payload: unknown;
    constructor(private table: string) {}
    select() {
      return this;
    }
    eq() {
      return this;
    }
    order() {
      return this;
    }
    upsert(payload: unknown) {
      this.op = "upsert";
      this.payload = payload;
      state.upserts.push({ table: this.table, payload });
      return this;
    }
    async maybeSingle() {
      return { data: state.existingConfig, error: state.configReadError };
    }
    async single() {
      if (state.singleResult.data === "__echo__") {
        return {
          data: { id: "row-1", ...(this.payload as Record<string, unknown>) },
          error: null,
        };
      }
      return state.singleResult;
    }
    then(resolve: (value: unknown) => void) {
      resolve(state.bulkResult);
    }
  }
  return {
    supabase: {
      from: (table: string) => new Builder(table),
      rpc: vi.fn(async () => ({ data: null, error: null })),
    },
  };
});

import { BusinessHoursService } from "@/core/business/BusinessHoursService";

const existingConfig = {
  id: "cfg-1",
  business_id: "biz-1",
  accepts_pickup: false,
  accepts_delivery: true,
  accepts_dine_in: false,
  uses_own_delivery: true,
  uses_platform_delivery: false,
  preparation_time_min: 55,
  advance_order_hours: 4,
  is_temporarily_closed: true,
  temporarily_closed_reason: "Reforma",
  temporarily_closed_until: "2026-12-25T00:00:00.000Z",
  created_at: "",
  updated_at: "",
};

beforeEach(() => {
  state.existingConfig = null;
  state.configReadError = null;
  state.singleResult = { data: "__echo__", error: null };
  state.bulkResult = { data: [], error: null };
  state.upserts = [];
});

describe("onda 304A: escrita de horários/config do gestor sem sucesso falso", () => {
  it("update parcial da config preserva os demais campos salvos", async () => {
    state.existingConfig = { ...existingConfig };
    const result = await BusinessHoursService.setOperationConfig({
      business_id: "biz-1",
      preparation_time_min: 40,
    });
    expect(result.error).toBeNull();
    expect(state.upserts).toHaveLength(1);
    // Contrato integrado: payload parcial — campo omitido nao entra no
    // upsert, entao o banco preserva o valor salvo.
    expect(state.upserts[0].payload).toEqual({
      business_id: "biz-1",
      preparation_time_min: 40,
    });
  });

  it("null explícito limpa o campo, sem apagar os outros", async () => {
    state.existingConfig = { ...existingConfig };
    await BusinessHoursService.setOperationConfig({
      business_id: "biz-1",
      is_temporarily_closed: false,
      temporarily_closed_reason: null,
      temporarily_closed_until: null,
    });
    expect(state.upserts[0].payload).toEqual({
      business_id: "biz-1",
      is_temporarily_closed: false,
      temporarily_closed_reason: null,
      temporarily_closed_until: null,
    });
  });

  it("config nova (sem linha) nasce com os defaults de sempre", async () => {
    const result = await BusinessHoursService.setOperationConfig({
      business_id: "biz-1",
      accepts_delivery: true,
    });
    expect(result.error).toBeNull();
    // Defaults de config nova sao do banco; payload so leva o enviado.
    expect(state.upserts[0].payload).toEqual({
      business_id: "biz-1",
      accepts_delivery: true,
    });
  });

  it("erro ao ler a config atual bloqueia a escrita (erro ≠ sem config)", async () => {
    state.configReadError = { message: "falha de leitura" };
    const result = await BusinessHoursService.setOperationConfig({
      business_id: "biz-1",
      preparation_time_min: 40,
    });
    expect(result.data).toBeNull();
    expect(result.error).toMatch(/falha de leitura/);
    expect(state.upserts).toHaveLength(0);
  });

  it("setBulkHours vazio/duplicado/dia inválido não finge salvamento", async () => {
    const empty = await BusinessHoursService.setBulkHours("biz-1", []);
    expect(empty.data).toBeNull();
    expect(empty.error).toBeTruthy();

    const dup = await BusinessHoursService.setBulkHours("biz-1", [
      { day_of_week: 1, opens_at: "08:00", closes_at: "18:00", is_closed: false },
      { day_of_week: 1, opens_at: "09:00", closes_at: "19:00", is_closed: false },
    ]);
    expect(dup.data).toBeNull();
    expect(dup.error).toBeTruthy();

    const invalid = await BusinessHoursService.setBulkHours("biz-1", [
      { day_of_week: 7, opens_at: "08:00", closes_at: "18:00", is_closed: false },
    ]);
    expect(invalid.data).toBeNull();
    expect(invalid.error).toBeTruthy();
    expect(state.upserts).toHaveLength(0);
  });

  it("setBulkHours exige confirmação de todas as linhas gravadas", async () => {
    state.bulkResult = { data: [{ day_of_week: 1 }], error: null };
    const partial = await BusinessHoursService.setBulkHours("biz-1", [
      { day_of_week: 1, opens_at: "08:00", closes_at: "18:00", is_closed: false },
      { day_of_week: 2, opens_at: "08:00", closes_at: "18:00", is_closed: false },
    ]);
    expect(partial.data).toBeNull();
    expect(partial.error).toBeTruthy();

    state.bulkResult = {
      data: [{ day_of_week: 1 }, { day_of_week: 2 }],
      error: null,
    };
    const ok = await BusinessHoursService.setBulkHours("biz-1", [
      { day_of_week: 1, opens_at: "08:00", closes_at: "18:00", is_closed: false },
      { day_of_week: 2, opens_at: "08:00", closes_at: "18:00", is_closed: false },
    ]);
    expect(ok).toEqual({ data: true, error: null });
  });

  it("escrita sem linha confirmada (data null, sem erro) vira erro", async () => {
    state.singleResult = { data: null, error: null };
    const day = await BusinessHoursService.setDayHours({
      business_id: "biz-1",
      day_of_week: 1,
      opens_at: "08:00",
      closes_at: "18:00",
    });
    expect(day.data).toBeNull();
    expect(day.error).toBeTruthy();

    const exception = await BusinessHoursService.setException({
      business_id: "biz-1",
      date: "2026-12-25",
      is_closed: true,
    });
    expect(exception.data).toBeNull();
    expect(exception.error).toBeTruthy();

    const config = await BusinessHoursService.setOperationConfig({
      business_id: "biz-1",
      accepts_delivery: true,
    });
    expect(config.data).toBeNull();
    expect(config.error).toBeTruthy();
  });
});
