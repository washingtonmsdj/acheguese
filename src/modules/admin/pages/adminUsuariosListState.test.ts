import { describe, expect, it } from "vitest";
import type {
  AdminUser,
  AdminUserListResult,
} from "@/core/admin/services/AdminUserService";
import {
  filterAdminUsers,
  normalizeAdminUserSearch,
  resolveAdminUserListState,
} from "./adminUsuariosListState";

function user(
  id: string,
  opts: { verified?: boolean; suspended?: boolean; roles?: string[] } = {},
): AdminUser {
  return {
    user_id: id,
    email: `${id}@example.com`,
    phone: "",
    created_at: "2026-01-01T00:00:00Z",
    last_sign_in_at: null,
    email_confirmed: true,
    primary_profile: {
      id: `profile-${id}`,
      profile_type: "personal",
      name: id,
      username: id,
      avatar_url: null,
      public_neighborhood: null,
      public_city: null,
      verified: opts.verified ?? false,
      is_active: true,
      is_suspended: opts.suspended ?? false,
      suspended_until: null,
      suspension_reason: null,
      reputation: 0,
      created_at: "2026-01-01T00:00:00Z",
    },
    profiles: [],
    roles: opts.roles ?? [],
  };
}

function result(
  users: AdminUser[],
  total: number,
  page = 0,
): AdminUserListResult {
  return { users, total, page, pageSize: 20 };
}

const base = {
  isLoading: false,
  hasError: false,
  page: 0,
  pageSize: 20,
  filter: "all" as const,
  filteredCount: 0,
};

describe("resolveAdminUserListState — erro ≠ vazio, count nulo ≠ 0", () => {
  it("erro sem dados: kind error e todos os contadores null (não 0)", () => {
    const state = resolveAdminUserListState({
      ...base,
      hasError: true,
      data: undefined,
    });
    expect(state.kind).toBe("error");
    expect(state.stats).toEqual({
      total: null,
      verifiedOnPage: null,
      suspendedOnPage: null,
      adminsOnPage: null,
    });
    expect(state.totalPages).toBeNull();
    expect(state.hasNextPage).toBe(false);
  });

  it("loading sem dados: kind loading e contadores null", () => {
    const state = resolveAdminUserListState({
      ...base,
      isLoading: true,
      data: undefined,
    });
    expect(state.kind).toBe("loading");
    expect(state.stats.total).toBeNull();
    expect(state.totalPages).toBeNull();
  });

  it("vazio real (página 0, total 0) é empty com total 0 confirmado", () => {
    const state = resolveAdminUserListState({
      ...base,
      data: result([], 0),
    });
    expect(state.kind).toBe("empty");
    expect(state.stats.total).toBe(0);
    expect(state.totalPages).toBe(1);
  });

  it("página > 0 vazia com total 0 fabricado pela Edge é out-of-range, total desconhecido", () => {
    const state = resolveAdminUserListState({
      ...base,
      page: 3,
      data: result([], 0, 3),
    });
    expect(state.kind).toBe("out-of-range");
    expect(state.stats.total).toBeNull();
    expect(state.totalPages).toBeNull();
    expect(state.hasPreviousPage).toBe(true);
    expect(state.hasNextPage).toBe(false);
  });

  it("erro com dados anteriores mantém lista e sinaliza staleWithError", () => {
    const users = [user("a", { verified: true })];
    const state = resolveAdminUserListState({
      ...base,
      hasError: true,
      data: result(users, 41),
      filteredCount: 1,
    });
    expect(state.kind).toBe("ready");
    expect(state.staleWithError).toBe(true);
    expect(state.stats.total).toBe(41);
    expect(state.totalPages).toBe(3);
    expect(state.hasNextPage).toBe(true);
  });
});

describe("filtros e contadores são só da página atual", () => {
  it("filtro sem match na página é filtered-empty, não empty global", () => {
    const users = [user("a"), user("b")];
    const state = resolveAdminUserListState({
      ...base,
      data: result(users, 100),
      filter: "suspended",
      filteredCount: filterAdminUsers(users, "suspended").length,
    });
    expect(state.kind).toBe("filtered-empty");
    expect(state.stats.suspendedOnPage).toBe(0);
    expect(state.stats.total).toBe(100);
    expect(state.hasNextPage).toBe(true);
  });

  it("contadores contam só a página, total é do conjunto buscado", () => {
    const users = [
      user("a", { verified: true, roles: ["admin"] }),
      user("b", { suspended: true }),
      user("c", { verified: true, roles: ["super_admin"] }),
    ];
    const state = resolveAdminUserListState({
      ...base,
      data: result(users, 250),
      filteredCount: 3,
    });
    expect(state.stats).toEqual({
      total: 250,
      verifiedOnPage: 2,
      suspendedOnPage: 1,
      adminsOnPage: 2,
    });
    expect(state.totalPages).toBe(13);
  });

  it("última página não tem próxima; página do meio tem ambas", () => {
    const last = resolveAdminUserListState({
      ...base,
      page: 2,
      data: result([user("a")], 41, 2),
      filteredCount: 1,
    });
    expect(last.hasNextPage).toBe(false);
    expect(last.hasPreviousPage).toBe(true);
  });
});

describe("normalizeAdminUserSearch", () => {
  it("trim e busca só de espaços vira undefined", () => {
    expect(normalizeAdminUserSearch("  ana  ")).toBe("ana");
    expect(normalizeAdminUserSearch("   ")).toBeUndefined();
    expect(normalizeAdminUserSearch("")).toBeUndefined();
  });
});
