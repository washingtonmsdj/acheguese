import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 287A — janela "expirando" de roles era incoerente:
// - o card/badge/analytics "Expirando · Próximos 7 dias" exibiam
//   `expiredRoles` (já vencidos, inclusive inativos);
// - `getExpiringRoles` não tinha piso (`gte now`), então todo role
//   vencido há qualquer tempo entrava em "expirando nos próximos
//   7 dias" e podia ser "renovado" a partir dessa lista;
// - janela inválida (NaN/<=0) gerava data inválida/passada e a
//   lista voltava vazia como se ninguém estivesse expirando.
// Contrato: SSOT ROLE_EXPIRING_WINDOW_DAYS; `expiringRoles` conta
// só ativos vencendo em [agora, agora+janela]; `expiredRoles`
// segue sendo já-vencidos; janela inválida lança (erro != vazio).

type Row = Record<string, unknown>;

const store = vi.hoisted(() => ({ rows: [] as Row[] }));

class FakeBuilder implements PromiseLike<{ data: Row[]; error: null }> {
  private filters: Array<(row: Row) => boolean> = [];
  private rangeSpec: [number, number] | null = null;

  select() {
    return this;
  }
  eq(column: string, value: unknown) {
    this.filters.push((row) => row[column] === value);
    return this;
  }
  not(column: string, operator: string, value: unknown) {
    if (operator === "is" && value === null) {
      this.filters.push((row) => row[column] !== null && row[column] !== undefined);
    }
    return this;
  }
  gte(column: string, value: unknown) {
    this.filters.push((row) => String(row[column] ?? "") >= String(value));
    return this;
  }
  lte(column: string, value: unknown) {
    this.filters.push((row) => String(row[column] ?? "") <= String(value));
    return this;
  }
  order() {
    return this;
  }
  range(from: number, to: number) {
    this.rangeSpec = [from, to];
    return this;
  }
  then<TResult1 = { data: Row[]; error: null }, TResult2 = never>(
    onfulfilled?: ((value: { data: Row[]; error: null }) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): Promise<TResult1 | TResult2> {
    const filtered = store.rows.filter((row) => this.filters.every((f) => f(row)));
    const data = this.rangeSpec
      ? filtered.slice(this.rangeSpec[0], this.rangeSpec[1] + 1)
      : filtered;
    return Promise.resolve({ data, error: null }).then(onfulfilled, onrejected);
  }
}

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: () => new FakeBuilder() },
}));
vi.mock("@/shared/utils/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock("@/core/infrastructure/edge-functions/edgeFunctionBroker", () => ({
  invokeSupabaseBroker: vi.fn(async () => {
    throw new Error("broker nao exercitado nesta spec");
  }),
}));

import {
  adminRolesService,
  ROLE_EXPIRING_WINDOW_DAYS,
} from "../AdminRolesService";

const DAY = 24 * 60 * 60 * 1000;
const at = (offsetDays: number) => new Date(Date.now() + offsetDays * DAY).toISOString();

function roleRow(n: number, overrides: Partial<Row> = {}): Row {
  return {
    id: `role-${n}`,
    user_id: `user-${n}`,
    role: "admin",
    granted_by: null,
    granted_at: at(-90),
    expires_at: null,
    is_active: true,
    ...overrides,
  };
}

beforeEach(() => {
  store.rows = [
    roleRow(1, { expires_at: at(-365) }), // vencido há 1 ano (ativo)
    roleRow(2, { expires_at: at(-1), is_active: false }), // vencido inativo
    roleRow(3, { expires_at: at(2) }), // expirando na janela
    roleRow(4, { expires_at: at(ROLE_EXPIRING_WINDOW_DAYS - 1) }), // expirando
    roleRow(5, { expires_at: at(ROLE_EXPIRING_WINDOW_DAYS + 1) }), // fora da janela
    roleRow(6, { expires_at: at(2), is_active: false }), // inativo na janela
    roleRow(7, { expires_at: null }), // nunca expira
  ];
});

describe("AdminRolesService janela de expiração (onda 287A)", () => {
  it("getStats separa já-expirados de expirando na janela", async () => {
    const stats = await adminRolesService.getStats();
    expect(stats.expiredRoles).toBe(2);
    expect(stats.expiringRoles).toBe(2);
  });

  it("getExpiringRoles não lista já-vencidos nem fora da janela/inativos", async () => {
    const expiring = await adminRolesService.getExpiringRoles();
    expect(expiring.map((r) => r.id).sort()).toEqual(["role-3", "role-4"]);
  });

  it("janela customizada respeita o piso e o teto", async () => {
    const expiring = await adminRolesService.getExpiringRoles(3);
    expect(expiring.map((r) => r.id)).toEqual(["role-3"]);
  });

  it("janela inválida lança — erro != lista vazia", async () => {
    await expect(adminRolesService.getExpiringRoles(Number.NaN)).rejects.toThrow(RangeError);
    await expect(adminRolesService.getExpiringRoles(0)).rejects.toThrow(RangeError);
    await expect(adminRolesService.getExpiringRoles(-7)).rejects.toThrow(RangeError);
  });
});
