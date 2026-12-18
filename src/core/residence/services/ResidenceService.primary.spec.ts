import { beforeEach, describe, expect, it, vi } from "vitest";

type Result = { data: unknown; error: { message: string } | null };
type Call = {
  update?: Record<string, unknown>;
  eq: Array<[string, unknown]>;
  in: Array<[string, unknown]>;
};

const state = vi.hoisted(() => ({
  results: [] as Result[],
  calls: [] as Call[],
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: () => {
      const call: Call = { eq: [], in: [] };
      state.calls.push(call);
      const builder: Record<string, unknown> = {};
      builder.select = () => builder;
      builder.update = (values: Record<string, unknown>) => {
        call.update = values;
        return builder;
      };
      builder.eq = (column: string, value: unknown) => {
        call.eq.push([column, value]);
        return builder;
      };
      builder.in = (column: string, values: unknown) => {
        call.in.push([column, values]);
        return builder;
      };
      builder.then = (
        onFulfilled: (value: Result) => unknown,
        onRejected?: (reason: unknown) => unknown,
      ) =>
        Promise.resolve(
          state.results.shift() ?? { data: null, error: null },
        ).then(onFulfilled, onRejected);
      return builder;
    },
  },
}));

import { residenceService } from "./ResidenceService";

const ok = (data: unknown): Result => ({ data, error: null });
const fail = (): Result => ({ data: null, error: { message: "boom" } });

beforeEach(() => {
  state.results = [];
  state.calls = [];
});

describe("setPrimaryResidence (conta/endereços, onda 283A)", () => {
  it("erro ao desmarcar a principal aborta sem marcar a nova (sem sucesso falso/duas principais)", async () => {
    state.results = [ok([{ id: "old" }]), fail()];
    await expect(
      residenceService.setPrimaryResidence("user-1", "new"),
    ).rejects.toThrow("Failed to set primary residence");
    expect(state.calls).toHaveLength(2);
    expect(state.calls.some((c) => c.update?.is_primary === true)).toBe(false);
  });

  it("erro ao ler a principal atual aborta antes de qualquer escrita", async () => {
    state.results = [fail()];
    await expect(
      residenceService.setPrimaryResidence("user-1", "new"),
    ).rejects.toThrow("Failed to set primary residence");
    expect(state.calls.every((c) => c.update === undefined)).toBe(true);
  });

  it("falha ao marcar a nova restaura a principal anterior e propaga o erro", async () => {
    state.results = [ok([{ id: "old" }]), ok(null), fail(), ok(null)];
    await expect(
      residenceService.setPrimaryResidence("user-1", "new"),
    ).rejects.toThrow("Failed to set primary residence");
    const restore = state.calls[3];
    expect(restore.update).toEqual({ is_primary: true });
    expect(restore.in).toEqual([["id", ["old"]]]);
    expect(restore.eq).toContainEqual(["user_id", "user-1"]);
  });

  it("residência de outro usuário (0 linhas) restaura e falha, sem sucesso", async () => {
    state.results = [ok([{ id: "old" }]), ok(null), ok([]), ok(null)];
    await expect(
      residenceService.setPrimaryResidence("user-1", "alheia"),
    ).rejects.toThrow("não encontrada ou sem permissão");
    // A marcação é escopada ao dono, não só ao id.
    expect(state.calls[2].eq).toContainEqual(["user_id", "user-1"]);
    expect(state.calls[3].in).toEqual([["id", ["old"]]]);
  });

  it("troca válida: desmarca, marca escopada ao dono, sem restauração", async () => {
    state.results = [ok([{ id: "old" }]), ok(null), ok([{ id: "new" }])];
    await expect(
      residenceService.setPrimaryResidence("user-1", "new"),
    ).resolves.toBeUndefined();
    expect(state.calls).toHaveLength(3);
    expect(state.calls[1].update).toEqual({ is_primary: false });
    expect(state.calls[2].update).toEqual({ is_primary: true });
    expect(state.calls[2].eq).toEqual([
      ["id", "new"],
      ["user_id", "user-1"],
    ]);
  });

  it("coordenada zero é coordenada válida, não ausência", () => {
    const residence = {
      address: { latitude: 0, longitude: -38.5 },
    } as Parameters<typeof residenceService.getCoordinates>[0];
    expect(residenceService.getCoordinates(residence)).toEqual({
      latitude: 0,
      longitude: -38.5,
    });
  });
});
