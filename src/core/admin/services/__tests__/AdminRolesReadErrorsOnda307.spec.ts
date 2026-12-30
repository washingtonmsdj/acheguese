import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 307A — AdminRolesService: as 4 leituras em lista
// (getRolesList, getUserRoleHistory, getExpiringRoles,
// getUsersByRole) tinham catch -> [] (registrado na 301A).
// Erro de leitura virava "nenhum role / nenhum expirando /
// historico vazio / ninguem com o papel" sem nada ter sido lido;
// na aba Expirando isso afirmava fila limpa e escondia roles
// vencendo. Contrato: erro lanca (como getStats/getAllRoles ja
// faziam); [] so quando a leitura concluiu vazia. A aba mostra
// erro+retry e loading, nunca o vazio em erro/carga.

type Row = Record<string, unknown>;

const store = vi.hoisted(() => ({
  rows: [] as Row[],
  fail: false,
}));

class FakeBuilder implements PromiseLike<{
  data: Row[] | null;
  error: { message: string } | null;
}> {
  select() {
    return this;
  }
  eq() {
    return this;
  }
  not() {
    return this;
  }
  gte() {
    return this;
  }
  lte() {
    return this;
  }
  order() {
    return this;
  }
  range() {
    return this;
  }
  then<TResult1, TResult2 = never>(
    onfulfilled?: ((value: {
      data: Row[] | null;
      error: { message: string } | null;
    }) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): Promise<TResult1 | TResult2> {
    const payload = store.fail
      ? { data: null, error: { message: "leitura falhou" } }
      : { data: store.rows, error: null };
    return Promise.resolve(payload).then(onfulfilled, onrejected);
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

import { adminRolesService } from "../AdminRolesService";

const roleRow: Row = {
  id: "role-1",
  user_id: "user-1",
  role: "admin",
  granted_by: null,
  granted_at: "2026-01-01T00:00:00.000Z",
  expires_at: null,
  is_active: true,
  user: { id: "user-1", email: "a@b.c" },
};
const historyRow: Row = {
  id: "hist-1",
  user_id: "user-1",
  role: "admin",
  action: "granted",
  performed_by: null,
  performed_at: "2026-01-01T00:00:00.000Z",
  reason: null,
};

const readers: Array<[string, () => Promise<unknown[]>, Row]> = [
  ["getRolesList", () => adminRolesService.getRolesList(), roleRow],
  [
    "getUserRoleHistory",
    () => adminRolesService.getUserRoleHistory("user-1"),
    historyRow,
  ],
  ["getExpiringRoles", () => adminRolesService.getExpiringRoles(7), roleRow],
  ["getUsersByRole", () => adminRolesService.getUsersByRole("admin"), roleRow],
];

describe("AdminRolesService — erro de leitura nao e lista vazia (307A)", () => {
  beforeEach(() => {
    store.rows = [];
    store.fail = false;
  });

  for (const [name, read, row] of readers) {
    it(`${name}: erro lanca em vez de devolver []`, async () => {
      store.fail = true;
      await expect(read()).rejects.toBeTruthy();
    });

    it(`${name}: vazio real continua [] e linha real e devolvida`, async () => {
      await expect(read()).resolves.toEqual([]);
      store.rows = [row];
      const result = await read();
      expect(result).toHaveLength(1);
    });
  }

  it("aba Expirando: erro+retry e loading antes do vazio", () => {
    const page = readFileSync(
      resolve(process.cwd(), "src/modules/admin/pages/AdminRoles.tsx"),
      "utf8",
    );
    // Composto com a main: query objeto + AdminErrorState com retry.
    expect(page).toContain("expiringQuery.isError");
    expect(page).toContain("expiringQuery.refetch()");
    const errorIdx = page.indexOf("expiringQuery.isError ? (");
    const emptyIdx = page.indexOf("Nenhum role expirando");
    expect(errorIdx).toBeGreaterThan(-1);
    expect(emptyIdx).toBeGreaterThan(errorIdx);
    expect(page).toContain("Falha ao carregar roles expirando");
  });
});
