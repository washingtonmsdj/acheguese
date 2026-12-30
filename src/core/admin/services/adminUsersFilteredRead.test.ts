import { describe, expect, it, vi } from "vitest";
import type {
  AdminUser,
  AdminUserListResult,
} from "@/core/admin/services/AdminUserService";
import {
  buildFilteredAdminUsersPage,
  collectAllAdminUsers,
  countAdminUsersByFilter,
} from "./adminUsersFilteredRead";

function user(
  id: string,
  opts: { verified?: boolean; suspended?: boolean; roles?: string[] } = {},
): AdminUser {
  return {
    user_id: id,
    primary_profile: {
      verified: opts.verified ?? false,
      is_suspended: opts.suspended ?? false,
    },
    roles: opts.roles ?? [],
  } as AdminUser;
}

function pageOf(
  users: AdminUser[],
  total: number,
  page: number,
  pageSize: number,
): AdminUserListResult {
  return { users, total, page, pageSize };
}

describe("adminUsersFilteredRead (onda 313A)", () => {
  it("coleta todas as páginas e o filtro enxerga suspenso fora da 1ª página", async () => {
    const all = [
      user("u1"),
      user("u2", { verified: true }),
      user("u3", { suspended: true }),
      user("u4", { roles: ["admin"] }),
      user("u5", { suspended: true, verified: true }),
    ];
    const fetchPage = vi.fn(async (page: number, pageSize: number) =>
      pageOf(all.slice(page * pageSize, page * pageSize + pageSize), all.length, page, pageSize),
    );

    const collected = await collectAllAdminUsers(fetchPage, 2);
    expect(collected.map((u) => u.user_id)).toEqual(["u1", "u2", "u3", "u4", "u5"]);
    expect(fetchPage).toHaveBeenCalledTimes(3);

    const suspended = buildFilteredAdminUsersPage(collected, "suspended", 0, 20);
    expect(suspended.total).toBe(2);
    expect(suspended.users.map((u) => u.user_id)).toEqual(["u3", "u5"]);
    expect(countAdminUsersByFilter(collected)).toEqual({
      verified: 2,
      suspended: 2,
      admins: 1,
    });
  });

  it("total zero provado retorna vazio; página filtrada pagina o resultado", async () => {
    await expect(
      collectAllAdminUsers(async (page, pageSize) => pageOf([], 0, page, pageSize), 100),
    ).resolves.toEqual([]);

    const many = Array.from({ length: 25 }, (_, i) =>
      user(`u${i}`, { suspended: true }),
    );
    const second = buildFilteredAdminUsersPage(many, "suspended", 1, 20);
    expect(second.total).toBe(25);
    expect(second.users).toHaveLength(5);
  });

  it("erro em página seguinte propaga — parcial nunca vira fila", async () => {
    const fetchPage = vi.fn(async (page: number, pageSize: number) => {
      if (page === 1) throw new Error("broker down");
      return pageOf([user("u1"), user("u2")], 3, page, pageSize);
    });
    await expect(collectAllAdminUsers(fetchPage, 2)).rejects.toThrow("broker down");
  });

  it.each([
    ["total muda no meio", [pageOf([user("u1")], 2, 0, 1), pageOf([user("u2")], 3, 1, 1)]],
    ["página curta antes do fim", [pageOf([user("u1")], 5, 0, 2)]],
    ["eco de página divergente", [pageOf([user("u1")], 1, 7, 2)]],
    ["eco de pageSize divergente", [pageOf([user("u1")], 1, 0, 50)]],
    ["página maior que o comandado", [pageOf([user("u1"), user("u2")], 2, 0, 1)]],
    ["excede o total", [pageOf([user("u1"), user("u2")], 1, 0, 2)]],
    ["duplicado entre páginas", [pageOf([user("u1")], 2, 0, 1), pageOf([user("u1")], 2, 1, 1)]],
    [
      "is_suspended não-boolean",
      [pageOf([user("u1", { suspended: "false" as unknown as boolean })], 1, 0, 2)],
    ],
    ["roles malformadas", [pageOf([user("u1", { roles: [1 as unknown as string] })], 1, 0, 2)]],
  ])("ack divergente rejeita: %s", async (_label, pages) => {
    let index = 0;
    const fetchPage = vi.fn(async () => pages[index++]);
    await expect(collectAllAdminUsers(fetchPage, _label === "eco de pageSize divergente" ? 2 : pages[0].pageSize)).rejects.toThrow();
  });

  it("pageSize inválido rejeita sem ler", async () => {
    const fetchPage = vi.fn(async (page: number, pageSize: number) =>
      pageOf([], 0, page, pageSize),
    );
    await expect(collectAllAdminUsers(fetchPage, 0)).rejects.toThrow();
    await expect(collectAllAdminUsers(fetchPage, 101)).rejects.toThrow();
    await expect(collectAllAdminUsers(fetchPage, Number.NaN)).rejects.toThrow();
    expect(fetchPage).not.toHaveBeenCalled();
  });
});
