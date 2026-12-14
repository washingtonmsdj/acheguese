import { beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";

type Row = Record<string, unknown>;
const pages: Row[][] = [];
const calls: Array<[string, ...unknown[]]> = [];

function builder() {
  const chain: Record<string, unknown> = {};
  for (const method of ["select", "order", "eq", "is", "in", "gt", "limit"]) {
    chain[method] = (...args: unknown[]) => {
      calls.push([method, ...args]);
      return chain;
    };
  }
  chain.range = (...args: unknown[]) => {
    calls.push(["range", ...args]);
    return Promise.resolve({ data: pages.shift() ?? [], error: null });
  };
  chain.single = () =>
    Promise.resolve({ data: pages.shift()?.[0] ?? null, error: null });
  return chain;
}

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: (table: string) => (calls.push(["from", table]), builder()) },
}));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

import { LocationsReadService } from "../LocationsReadService";

const row = (id: string): Row => ({
  id,
  name: id,
  type: "city",
  parent_id: "state-1",
  slug: id,
  created_at: "2026-01-01",
});

beforeEach(() => {
  pages.length = 0;
  calls.length = 0;
});

describe("LocationsReadService leitura por nível (#305)", () => {
  it("getByParent filtra por pai com projeção enxuta, sem select *", async () => {
    pages.push([row("a"), row("b")]);
    const result = await LocationsReadService.getByParent("state-1");
    expect(result.map((r) => r.id)).toEqual(["a", "b"]);
    expect(calls).toContainEqual([
      "select",
      "id,name,type,parent_id,slug,created_at",
    ]);
    expect(calls).toContainEqual(["eq", "parent_id", "state-1"]);
    expect(calls.some((c) => c[1] === "*")).toBe(false);
  });

  it("getRoots lê só raízes (parent_id nulo)", async () => {
    pages.push([row("br")]);
    await LocationsReadService.getRoots();
    expect(calls).toContainEqual(["is", "parent_id", null]);
  });

  it("getByType pagina além de 1000 sem truncar", async () => {
    pages.push(
      Array.from({ length: 1000 }, (_, i) => row(`c${i}`)),
      [row("extra")],
    );
    const result = await LocationsReadService.getByType("city");
    expect(result).toHaveLength(1001);
    expect(calls.filter((c) => c[0] === "range")).toEqual([
      ["range", 0, 999],
      ["range", 1000, 1999],
    ]);
  });

  it("prefetch não duplica varredura completa", () => {
    const source = fs.readFileSync(
      path.join(
        process.cwd(),
        "src/core/location/hooks/useLocationsOptimized.ts",
      ),
      "utf8",
    );
    const prefetch = source.slice(source.indexOf("usePrefetchLocations"));
    expect(prefetch).toContain("getRoots()");
    expect(prefetch).not.toContain("getAll()");
    expect(prefetch).not.toContain("getTree()");
  });
});
