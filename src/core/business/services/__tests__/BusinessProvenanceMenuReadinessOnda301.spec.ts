import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;

const state = vi.hoisted(() => ({
  tables: {} as Record<string, Row[]>,
  failOn: null as null | ((table: string, from: number) => boolean),
  nullDataOn: null as string | null,
}));

vi.mock("@/integrations/supabase", () => {
  class Query {
    private filters: Array<(row: Row) => boolean> = [];
    private rangeFrom: number | null = null;
    private rangeTo: number | null = null;

    constructor(private table: string) {}

    select() {
      return this;
    }
    eq(field: string, value: unknown) {
      this.filters.push((row) => row[field] === value);
      return this;
    }
    in(field: string, values: unknown[]) {
      const set = new Set(values);
      this.filters.push((row) => set.has(row[field]));
      return this;
    }
    order() {
      return this;
    }
    range(from: number, to: number) {
      this.rangeFrom = from;
      this.rangeTo = to;
      return this;
    }
    limit() {
      return this;
    }
    then(
      resolve: (value: { data: unknown; error: unknown }) => void,
    ) {
      const from = this.rangeFrom ?? 0;
      if (state.failOn?.(this.table, from)) {
        resolve({ data: null, error: { message: "boom" } });
        return;
      }
      if (state.nullDataOn === this.table) {
        resolve({ data: null, error: null });
        return;
      }
      const rows = (state.tables[this.table] ?? [])
        .filter((row) => this.filters.every((filter) => filter(row)))
        .sort((a, b) => String(a.id).localeCompare(String(b.id)));
      // PostgREST: sem range, teto silencioso de 1000 linhas.
      const data =
        this.rangeFrom === null
          ? rows.slice(0, 1000)
          : rows.slice(this.rangeFrom, (this.rangeTo ?? from) + 1);
      resolve({ data, error: null });
    }
  }
  return {
    supabase: {
      from: (table: string) => new Query(table),
      rpc: vi.fn(),
    },
  };
});

import { BusinessProvenanceService } from "../BusinessProvenanceService";

const NOW = new Date("2026-12-12T12:00:00Z");
const pad = (n: number) => String(n).padStart(6, "0");
const verifiedMetadata = {
  provenance: {
    sources: [
      {
        url: "https://loja.example",
        method: "dono-confirmou",
        captured_at: "2026-12-10",
      },
    ],
  },
};

function seedBusinesses(count: number, readyIds = new Set<number>()) {
  state.tables = {
    menus: Array.from({ length: count }, (_, i) => ({
      id: `m${pad(i)}`,
      business_id: `b${pad(i)}`,
      is_active: true,
    })),
    business_data: Array.from({ length: count }, (_, i) => ({
      id: `b${pad(i)}`,
      business_name: `Loja ${pad(i)}`,
    })),
    menu_categories: Array.from({ length: count }, (_, i) => ({
      id: `c${pad(i)}`,
      menu_id: `m${pad(i)}`,
    })),
    menu_items: Array.from({ length: count }, (_, i) => ({
      id: `i${pad(i)}`,
      name: "Item",
      category_id: `c${pad(i)}`,
      is_available: true,
      metadata: readyIds.has(i) ? verifiedMetadata : null,
    })),
  };
}

describe("listMenuReadiness exaustivo (onda 301)", () => {
  beforeEach(() => {
    state.tables = {};
    state.failOn = null;
    state.nullDataOn = null;
  });

  it("nao para nos 500 menus: total e readyCount cobrem o inventario", async () => {
    seedBusinesses(501, new Set([500]));
    const page = await BusinessProvenanceService.listMenuReadiness(100, NOW);
    expect(page.total).toBe(501);
    expect(page.readyCount).toBe(1);
    expect(page.entries).toHaveLength(100);
    expect(page.entries[0].businessId).toBe(`b${pad(500)}`);
    expect(page.entries[0].ready).toBe(true);
  });

  it("categorias e itens alem do teto de 1000 entram na contagem", async () => {
    seedBusinesses(1);
    state.tables.menu_categories = Array.from({ length: 1001 }, (_, i) => ({
      id: `c${pad(i)}`,
      menu_id: `m${pad(0)}`,
    }));
    state.tables.menu_items = Array.from({ length: 1001 }, (_, i) => ({
      id: `i${pad(i)}`,
      name: "Item",
      category_id: `c${pad(i)}`,
      is_available: true,
      metadata: i === 1000 ? verifiedMetadata : null,
    }));
    const page = await BusinessProvenanceService.listMenuReadiness(100, NOW);
    expect(page.total).toBe(1);
    expect(page.entries[0].availableItems).toBe(1001);
    expect(page.entries[0].verifiedItems).toBe(1);
    expect(page.entries[0].ready).toBe(true);
  });

  it("erro na pagina 2 de itens sobe, nao devolve parcial", async () => {
    seedBusinesses(1);
    state.tables.menu_items = Array.from({ length: 1001 }, (_, i) => ({
      id: `i${pad(i)}`,
      name: "Item",
      category_id: `c${pad(0)}`,
      is_available: true,
      metadata: null,
    }));
    state.failOn = (table, from) => table === "menu_items" && from > 0;
    await expect(
      BusinessProvenanceService.listMenuReadiness(100, NOW),
    ).rejects.toThrow("Nao foi possivel carregar os cardapios");
  });

  it("data null sem erro e malformado, nao vira fila vazia", async () => {
    seedBusinesses(1);
    state.nullDataOn = "menus";
    await expect(
      BusinessProvenanceService.listMenuReadiness(100, NOW),
    ).rejects.toThrow("Nao foi possivel carregar os cardapios");
  });

  it("linha malformada e limite invalido falham fechado", async () => {
    seedBusinesses(1);
    state.tables.menus = [{ id: `m${pad(0)}`, is_active: true }];
    await expect(
      BusinessProvenanceService.listMenuReadiness(100, NOW),
    ).rejects.toThrow("Nao foi possivel carregar os cardapios");
    await expect(
      BusinessProvenanceService.listMenuReadiness(Number.NaN, NOW),
    ).rejects.toThrow("Limite invalido");
  });

  it("sem menu ativo: total zero honesto", async () => {
    seedBusinesses(0);
    await expect(
      BusinessProvenanceService.listMenuReadiness(100, NOW),
    ).resolves.toEqual({ entries: [], total: 0, readyCount: 0 });
  });
});
