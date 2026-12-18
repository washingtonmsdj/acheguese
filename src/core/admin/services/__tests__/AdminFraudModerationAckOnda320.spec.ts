import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  result: { data: [] as unknown, error: null as unknown },
  selected: [] as string[],
  updated: [] as Record<string, unknown>[],
  filters: [] as [string, unknown][],
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: vi.fn(() => {
      const b: Record<string, unknown> = {};
      b.select = vi.fn((columns?: string) => {
        state.selected.push(columns ?? "");
        return b;
      });
      b.update = vi.fn((values: Record<string, unknown>) => {
        state.updated.push(values);
        return b;
      });
      b.eq = vi.fn((column: string, value: unknown) => {
        state.filters.push([column, value]);
        return b;
      });
      b.then = (r: (v: typeof state.result) => unknown) =>
        Promise.resolve(state.result).then(r);
      return b;
    }),
  },
}));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

import { AdminFraudService } from "../AdminFraudService";

describe("AdminFraudService.updateAlertStatus ack exato (onda 320A)", () => {
  beforeEach(() => {
    state.result = { data: [], error: null };
    state.selected = [];
    state.updated = [];
    state.filters = [];
  });

  it("sucesso so com exatamente o alerta comandado no status comandado", async () => {
    state.result = { data: [{ id: "a1", status: "confirmed" }], error: null };
    await expect(
      AdminFraudService.updateAlertStatus("a1", "confirmed", "fraude provada"),
    ).resolves.toBeUndefined();
    expect(state.filters).toEqual([["id", "a1"]]);
    expect(state.selected).toEqual(["id, status"]);
    expect(state.updated[0]).toMatchObject({
      status: "confirmed",
      resolution_notes: "fraude provada",
    });
  });

  it.each([
    ["outro alerta", [{ id: "a2", status: "confirmed" }]],
    ["status oposto ao comandado", [{ id: "a1", status: "false_positive" }]],
    ["status anterior (nada mudou)", [{ id: "a1", status: "pending" }]],
    [
      "varias linhas",
      [
        { id: "a1", status: "confirmed" },
        { id: "a2", status: "confirmed" },
      ],
    ],
    ["sem id", [{ status: "confirmed" }]],
    ["sem status", [{ id: "a1" }]],
    ["linha nula", [null]],
    ["vazio", []],
    ["nulo", null],
    ["nao-array", { id: "a1", status: "confirmed" }],
  ])("ack %s nao vira revisao feita", async (_label, data) => {
    state.result = { data, error: null };
    await expect(
      AdminFraudService.updateAlertStatus("a1", "confirmed", "ok"),
    ).rejects.toThrow(/sem permissao/);
  });

  it("erro do banco propaga mesmo com ack aparentemente valido", async () => {
    state.result = {
      data: [{ id: "a1", status: "investigating" }],
      error: { message: "rls denied" },
    };
    await expect(
      AdminFraudService.updateAlertStatus("a1", "investigating"),
    ).rejects.toMatchObject({ message: "rls denied" });
  });
});
