import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
const pages: Row[][] = [];
const singles: Array<{ data: Row | null; error: unknown }> = [];
const results: Array<{ data: unknown; error: unknown; count?: number | null }> = [];
const calls: Array<[string, ...unknown[]]> = [];

function builder() {
  const chain: Record<string, unknown> = {};
  for (const method of ["select", "order", "eq", "in", "like"]) {
    chain[method] = (...args: unknown[]) => {
      calls.push([method, ...args]);
      return chain;
    };
  }
  // findActiveByTypes/findAll terminam em range; findByIds aguarda a chain.
  chain.range = (...args: unknown[]) => {
    calls.push(["range", ...args]);
    return Promise.resolve(results.shift() ?? { data: pages.shift() ?? [], error: null });
  };
  chain.maybeSingle = () =>
    Promise.resolve(singles.shift() ?? { data: null, error: null });
  chain.then = (resolve: (value: unknown) => unknown) => {
    if (results.length > 0) return Promise.resolve(results.shift()).then(resolve);
    const page = pages.shift() ?? [];
    // Head counts enfileiram { data, error, count } direto; listas viram data.
    const payload = Array.isArray(page) ? { data: page, error: null } : page;
    return Promise.resolve(payload).then(resolve);
  };
  return chain;
}

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: (table: string) => (calls.push(["from", table]), builder()) },
}));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

import { LocationRepositorySupabase } from "./LocationRepositorySupabase";
import { LocationErrorCode, LocationType } from "../types";

const row = (id: string): Row => ({
  id,
  parent_id: "state-1",
  type: "city",
  slug: id,
  name: id,
  full_name: id,
  geographic_path: `/br/ba/${id}`,
  status: "active",
  metadata: {},
  created_at: "2026-01-01",
  updated_at: "2026-01-01",
});

beforeEach(() => {
  pages.length = 0;
  singles.length = 0;
  results.length = 0;
  calls.length = 0;
});

describe("LocationRepositorySupabase leitura do seletor (#305)", () => {
  it("findActiveByTypes filtra status+tipos no servidor, projeção enxuta, sem select *", async () => {
    pages.push([row("salvador")]);
    const repo = new LocationRepositorySupabase();
    const result = await repo.findActiveByTypes([
      LocationType.CITY,
      LocationType.DISTRICT,
      LocationType.NEIGHBORHOOD,
    ]);
    expect(result.map((r) => r.id)).toEqual(["salvador"]);
    expect(calls).toContainEqual(["eq", "status", "active"]);
    expect(calls).toContainEqual([
      "in",
      "type",
      [LocationType.CITY, LocationType.DISTRICT, LocationType.NEIGHBORHOOD],
    ]);
    const select = calls.find((c) => c[0] === "select");
    expect(select?.[1]).toContain("geographic_path");
    expect(select?.[1]).toContain("metadata");
    expect(calls.some((c) => c[1] === "*")).toBe(false);
  });

  it("findActiveByTypes pagina além de 1000 sem truncar", async () => {
    pages.push(
      Array.from({ length: 1000 }, (_, i) => row(`c${i}`)),
      [row("extra")],
    );
    const repo = new LocationRepositorySupabase();
    const result = await repo.findActiveByTypes([LocationType.CITY]);
    expect(result).toHaveLength(1001);
    expect(calls.filter((c) => c[0] === "range")).toEqual([
      ["range", 0, 999],
      ["range", 1000, 1999],
    ]);
  });

  it("findActiveByTypes com lista vazia não consulta o banco", async () => {
    const repo = new LocationRepositorySupabase();
    await expect(repo.findActiveByTypes([])).resolves.toEqual([]);
    expect(calls).toEqual([]);
  });

  it("findByIds deduplica, ignora vazios e usa projeção enxuta", async () => {
    pages.push([row("anchor")]);
    const repo = new LocationRepositorySupabase();
    const result = await repo.findByIds(["anchor", "anchor", ""]);
    expect(result.map((r) => r.id)).toEqual(["anchor"]);
    expect(calls).toContainEqual(["in", "id", ["anchor"]]);
    expect(calls.some((c) => c[1] === "*")).toBe(false);
  });

  it("findActiveByTypesAndPathPrefix filtra tipo+status+prefixo no servidor", async () => {
    pages.push([row("salvador")]);
    const repo = new LocationRepositorySupabase();
    const result = await repo.findActiveByTypesAndPathPrefix([LocationType.CITY], "/br/ba/");
    expect(result.map((r) => r.id)).toEqual(["salvador"]);
    expect(calls).toContainEqual(["eq", "status", "active"]);
    expect(calls).toContainEqual(["in", "type", [LocationType.CITY]]);
    expect(calls).toContainEqual(["like", "geographic_path", "/br/ba/%"]);
    expect(calls.some((c) => c[1] === "*")).toBe(false);
  });

  it("findActiveByTypesAndPathPrefix vazio não consulta", async () => {
    const repo = new LocationRepositorySupabase();
    await expect(repo.findActiveByTypesAndPathPrefix([], "/br/ba/")).resolves.toEqual([]);
    await expect(repo.findActiveByTypesAndPathPrefix([LocationType.CITY], "")).resolves.toEqual([]);
    expect(calls).toEqual([]);
  });

  it("findAll também usa projeção enxuta (sem select *)", async () => {
    pages.push([row("a")]);
    const repo = new LocationRepositorySupabase();
    await repo.findAll();
    expect(calls.some((c) => c[1] === "*")).toBe(false);
  });

  it("findActiveChildren filtra pai+tipo+ativo, ordem name+id e pagina alem de 1000", async () => {
    pages.push(
      Array.from({ length: 1000 }, (_, i) => row(`c${i}`)),
      [row("extra")],
    );
    const repo = new LocationRepositorySupabase();
    const result = await repo.findActiveChildren("state-1", LocationType.CITY);
    expect(result).toHaveLength(1001);
    expect(calls).toContainEqual(["eq", "parent_id", "state-1"]);
    expect(calls).toContainEqual(["eq", "type", LocationType.CITY]);
    expect(calls).toContainEqual(["eq", "status", "active"]);
    expect(calls.filter((c) => c[0] === "order")).toEqual([
      ["order", "name", { ascending: true }],
      ["order", "id", { ascending: true }],
      ["order", "name", { ascending: true }],
      ["order", "id", { ascending: true }],
    ]);
    expect(calls.filter((c) => c[0] === "range")).toEqual([
      ["range", 0, 999],
      ["range", 1000, 1999],
    ]);
    expect(calls.some((c) => c[1] === "*")).toBe(false);
  });

  it("countActiveByType usa head count com projecao id e devolve o total", async () => {
    pages.push({ data: null, error: null, count: 5570 } as never);
    const repo = new LocationRepositorySupabase();
    await expect(repo.countActiveByType(LocationType.CITY)).resolves.toBe(5570);
    expect(calls).toContainEqual(["select", "id", { count: "exact", head: true }]);
    expect(calls).toContainEqual(["eq", "type", LocationType.CITY]);
    expect(calls).toContainEqual(["eq", "status", "active"]);
  });

  it("countActiveChildrenByParent conta por pai e deduplica", async () => {
    pages.push(
      { data: null, error: null, count: 417 } as never,
      { data: null, error: null, count: 645 } as never,
    );
    const repo = new LocationRepositorySupabase();
    const counts = await repo.countActiveChildrenByParent(
      ["ba", "sp", "ba"],
      LocationType.CITY,
    );
    expect(counts.get("ba")).toBe(417);
    expect(counts.get("sp")).toBe(645);
    expect(calls.filter((c) => c[0] === "from")).toHaveLength(2);
  });
});

describe("LocationRepositorySupabase ancestrais e payload fail-closed (onda 297B)", () => {
  const node = (id: string, parent_id: string | null): Row => ({
    ...row(id),
    parent_id,
  });
  const found = (r: Row) => ({ data: r, error: null });

  it("findAncestors sem include_self NÃO inclui o próprio nó", async () => {
    singles.push(
      found(node("bairro", "cidade")),
      found(node("cidade", "estado")),
      found(node("estado", null)),
    );
    const repo = new LocationRepositorySupabase();
    const ancestors = await repo.findAncestors("bairro", false);
    expect(ancestors.map((a) => a.id)).toEqual(["cidade", "estado"]);
  });

  it("findAncestors com include_self inclui o próprio nó primeiro", async () => {
    singles.push(
      found(node("bairro", "cidade")),
      found(node("cidade", null)),
    );
    const repo = new LocationRepositorySupabase();
    const ancestors = await repo.findAncestors("bairro", true);
    expect(ancestors.map((a) => a.id)).toEqual(["bairro", "cidade"]);
  });

  it("findAncestors de location inexistente lança, não devolve []", async () => {
    singles.push({ data: null, error: null });
    const repo = new LocationRepositorySupabase();
    await expect(repo.findAncestors("fantasma", true)).rejects.toMatchObject({
      code: LocationErrorCode.LOCATION_NOT_FOUND,
    });
  });

  it("findAncestors com pai pendurado lança, não trunca a cadeia em silêncio", async () => {
    singles.push(found(node("bairro", "cidade-sumida")), { data: null, error: null });
    const repo = new LocationRepositorySupabase();
    await expect(repo.findAncestors("bairro", false)).rejects.toMatchObject({
      code: LocationErrorCode.PARENT_NOT_FOUND,
    });
  });

  it("findAncestors com ciclo na hierarquia lança em vez de loop infinito", async () => {
    singles.push(
      found(node("a", "b")),
      found(node("b", "a")),
      found(node("a", "b")),
      found(node("b", "a")),
    );
    const repo = new LocationRepositorySupabase();
    await expect(repo.findAncestors("a", true)).rejects.toMatchObject({
      code: LocationErrorCode.CIRCULAR_REFERENCE,
    });
  });

  it("findChildren com UUID inválido lança sem consultar o banco", async () => {
    const repo = new LocationRepositorySupabase();
    await expect(repo.findChildren("salvador", {})).rejects.toMatchObject({
      code: LocationErrorCode.INVALID_LOCATION_ID,
    });
    expect(calls).toEqual([]);
  });

  it("findChildren com data null sem erro lança (erro ≠ vazio)", async () => {
    results.push({ data: null, error: null, count: null });
    const repo = new LocationRepositorySupabase();
    await expect(
      repo.findChildren("11111111-1111-4111-8111-111111111111", {}),
    ).rejects.toMatchObject({ code: LocationErrorCode.DATABASE_ERROR });
  });

  it("findChildren com count null lança em vez de total_count 0 falso", async () => {
    results.push({ data: [row("cidade")], error: null, count: null });
    const repo = new LocationRepositorySupabase();
    await expect(
      repo.findChildren("11111111-1111-4111-8111-111111111111", {}),
    ).rejects.toMatchObject({ code: LocationErrorCode.DATABASE_ERROR });
  });

  it("findAll com página null sem erro lança em vez de truncar o catálogo", async () => {
    results.push({ data: null, error: null });
    const repo = new LocationRepositorySupabase();
    await expect(repo.findAll()).rejects.toMatchObject({
      code: LocationErrorCode.DATABASE_ERROR,
    });
  });

  it("findByIds com data null sem erro lança (erro ≠ vazio)", async () => {
    results.push({ data: null, error: null });
    const repo = new LocationRepositorySupabase();
    await expect(repo.findByIds(["anchor"])).rejects.toMatchObject({
      code: LocationErrorCode.DATABASE_ERROR,
    });
  });
});
