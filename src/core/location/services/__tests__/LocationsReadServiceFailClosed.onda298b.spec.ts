import { beforeEach, describe, expect, it, vi } from "vitest";

type Response = {
  data: unknown;
  error: { message: string; code?: string } | null;
  count?: number | null;
};
const responses: Response[] = [];
const calls: string[] = [];

function builder() {
  const chain: Record<string, unknown> = {};
  for (const method of ["select", "order", "eq", "is", "in", "gt", "limit", "range"]) {
    chain[method] = () => {
      calls.push(method);
      return chain;
    };
  }
  chain.single = () => Promise.resolve(responses.shift());
  chain.then = (
    onFulfilled: (value: Response | undefined) => unknown,
    onRejected?: (reason: unknown) => unknown,
  ) => Promise.resolve(responses.shift()).then(onFulfilled, onRejected);
  return chain;
}

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: () => builder() },
}));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

import { LocationsReadService } from "../LocationsReadService";

const row = (id: string, parent_id: string | null = null) => ({
  id,
  name: id,
  type: "city",
  parent_id,
  slug: id,
  created_at: "2026-01-01",
});
const ok = (data: unknown, count?: number | null): Response => ({
  data,
  error: null,
  count,
});

beforeEach(() => {
  responses.length = 0;
  calls.length = 0;
});

describe("LocationsReadService fail-closed (onda 298B)", () => {
  it("getByParent: data null sem error não vira nível vazio", async () => {
    responses.push(ok(null));
    await expect(LocationsReadService.getByParent("state-1")).rejects.toThrow(
      /Resposta inválida/,
    );
  });

  it("getByParent: pai vazio é rejeitado sem consultar o banco", async () => {
    await expect(LocationsReadService.getByParent("  ")).rejects.toThrow(
      /parent_id inválido/,
    );
    expect(calls).toEqual([]);
  });

  it("getByParent: linha sem id não entra no seletor", async () => {
    responses.push(ok([{ ...row("a"), id: "" }]));
    await expect(LocationsReadService.getByParent(null)).rejects.toThrow(
      /Resposta inválida/,
    );
  });

  it("getAllComplete: count ausente não prova catálogo vazio", async () => {
    responses.push(ok([], null));
    await expect(LocationsReadService.getAllComplete()).rejects.toThrow(
      /Resposta inválida/,
    );
  });

  it("getAllComplete: total divergente das linhas lidas lança", async () => {
    responses.push(ok([row("a")], 2), ok([], 2));
    await expect(LocationsReadService.getAllComplete()).rejects.toThrow(
      /stopped at 1\/2/,
    );
  });

  it("getAllCompleteForPublicRouting: data null não encerra como completo", async () => {
    responses.push(
      ok([
        {
          id: "a",
          type: "city",
          status: "active",
          geographic_path: "br/ba/salvador",
          metadata: null,
        },
      ]),
      ok(null),
    );
    await expect(
      LocationsReadService.getAllCompleteForPublicRouting(),
    ).rejects.toThrow(/Resposta inválida/);
  });

  it("getAllCompleteForPublicRouting: path inválido no meio da página lança", async () => {
    responses.push(
      ok([
        {
          id: "a",
          type: "city",
          status: "active",
          geographic_path: "",
          metadata: null,
        },
        {
          id: "b",
          type: "city",
          status: "active",
          geographic_path: "br/ba/salvador",
          metadata: null,
        },
      ]),
    );
    await expect(
      LocationsReadService.getAllCompleteForPublicRouting(),
    ).rejects.toThrow(/Resposta inválida/);
  });

  it("getById: inexistente (PGRST116) retorna null, não erro", async () => {
    responses.push({
      data: null,
      error: { message: "no rows", code: "PGRST116" },
    });
    await expect(LocationsReadService.getById("missing")).resolves.toBeNull();
  });

  it("getById: data null sem error é resposta inválida, não ausência", async () => {
    responses.push(ok(null));
    await expect(LocationsReadService.getById("a")).rejects.toThrow(
      /Resposta inválida/,
    );
  });

  it("getTree: órfão não some da árvore em silêncio", async () => {
    responses.push(ok([row("root"), row("child", "missing-parent")], 2));
    await expect(LocationsReadService.getTree()).rejects.toThrow(/órfã/);
  });

  it("getTree: árvore válida continua montando", async () => {
    responses.push(ok([row("root"), row("child", "root")], 2));
    const tree = await LocationsReadService.getTree();
    expect(tree).toHaveLength(1);
    expect(tree[0]?.children?.map((c) => c.id)).toEqual(["child"]);
  });
});
