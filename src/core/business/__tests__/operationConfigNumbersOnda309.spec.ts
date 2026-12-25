import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  upserts: [] as Array<{ table: string; payload: Record<string, unknown> }>,
}));

vi.mock("@/integrations/supabase", () => {
  class Builder {
    private payload: Record<string, unknown> = {};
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
    upsert(payload: Record<string, unknown>) {
      this.payload = payload;
      state.upserts.push({ table: this.table, payload });
      return this;
    }
    async maybeSingle() {
      return { data: null, error: null };
    }
    async single() {
      return { data: { id: "cfg-1", ...this.payload }, error: null };
    }
    then(resolve: (value: unknown) => void) {
      resolve({ data: [], error: null });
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

beforeEach(() => {
  state.upserts = [];
});

describe("onda 309A: números da config operacional do gestor", () => {
  it.each([
    ["tempo de preparo negativo", { preparation_time_min: -5 }],
    ["tempo de preparo fracionário", { preparation_time_min: 12.5 }],
    ["tempo de preparo NaN", { preparation_time_min: Number.NaN }],
    ["antecedência negativa", { advance_order_hours: -2 }],
    ["antecedência fracionária", { advance_order_hours: 1.5 }],
    ["antecedência infinita", { advance_order_hours: Number.POSITIVE_INFINITY }],
  ])("%s é recusado sem gravar nada", async (_label, input) => {
    const result = await BusinessHoursService.setOperationConfig({
      business_id: "biz-1",
      ...input,
    });
    expect(result.data).toBeNull();
    expect(result.error).toBeTruthy();
    expect(state.upserts).toHaveLength(0);
  });

  it("zero explícito e antecedência nula continuam válidos", async () => {
    const result = await BusinessHoursService.setOperationConfig({
      business_id: "biz-1",
      preparation_time_min: 0,
      advance_order_hours: null,
    });
    expect(result.error).toBeNull();
    expect(state.upserts).toHaveLength(1);
    expect(state.upserts[0].payload).toMatchObject({
      preparation_time_min: 0,
      advance_order_hours: null,
    });
  });

  it("valores inteiros positivos gravam como informados", async () => {
    const result = await BusinessHoursService.setOperationConfig({
      business_id: "biz-1",
      preparation_time_min: 45,
      advance_order_hours: 3,
    });
    expect(result.error).toBeNull();
    expect(state.upserts[0].payload).toMatchObject({
      preparation_time_min: 45,
      advance_order_hours: 3,
    });
  });
});
