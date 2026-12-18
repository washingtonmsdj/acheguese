import type {
  AdminUser,
  AdminUserListResult,
} from "@/core/admin/services/AdminUserService";

export type AdminUserFilter = "all" | "verified" | "suspended" | "admin";

export interface AdminUserFilterCounts {
  verified: number;
  suspended: number;
  admins: number;
}

const ADMIN_ROLES = new Set(["admin", "super_admin"]);

export function matchesAdminUserFilter(
  user: AdminUser,
  filter: AdminUserFilter,
): boolean {
  if (filter === "verified") return user.primary_profile.verified;
  if (filter === "suspended") return user.primary_profile.is_suspended;
  if (filter === "admin") return user.roles.some((role) => ADMIN_ROLES.has(role));
  return true;
}

export function countAdminUsersByFilter(
  users: AdminUser[],
): AdminUserFilterCounts {
  return {
    verified: users.filter((user) => matchesAdminUserFilter(user, "verified"))
      .length,
    suspended: users.filter((user) => matchesAdminUserFilter(user, "suspended"))
      .length,
    admins: users.filter((user) => matchesAdminUserFilter(user, "admin")).length,
  };
}

function assertFilterableUser(user: AdminUser): void {
  if (
    !user ||
    typeof user.user_id !== "string" ||
    user.user_id.trim() === "" ||
    !user.primary_profile ||
    typeof user.primary_profile.verified !== "boolean" ||
    typeof user.primary_profile.is_suspended !== "boolean" ||
    !Array.isArray(user.roles) ||
    user.roles.some((role) => typeof role !== "string")
  ) {
    throw new Error("Invalid admin user row while applying filter");
  }
}

/**
 * O broker `admin-list-users` não aceita filtro de verificado/suspenso/admin.
 * Filtrar só a página exibida afirmava "nenhum suspenso" com suspensos nas
 * outras páginas. A leitura filtrada, portanto, percorre todas as páginas da
 * busca e só conclui com o total provado: total que muda no meio, página
 * curta antes do fim, eco de paginação divergente ou usuário duplicado é
 * erro visível — parcial nunca vira fila filtrada.
 */
export async function collectAllAdminUsers(
  fetchPage: (page: number, pageSize: number) => Promise<AdminUserListResult>,
  pageSize = 100,
): Promise<AdminUser[]> {
  if (!Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > 100) {
    throw new Error("Invalid admin user page size");
  }

  const collected: AdminUser[] = [];
  const seen = new Set<string>();
  let expectedTotal: number | null = null;

  for (let page = 0; ; page += 1) {
    const result = await fetchPage(page, pageSize);
    if (
      !result ||
      !Array.isArray(result.users) ||
      !Number.isSafeInteger(result.total) ||
      result.total < 0 ||
      result.page !== page ||
      result.pageSize !== pageSize ||
      result.users.length > pageSize
    ) {
      throw new Error("Invalid admin user page while applying filter");
    }
    if (expectedTotal === null) {
      expectedTotal = result.total;
    } else if (result.total !== expectedTotal) {
      throw new Error("Admin user total changed while applying filter");
    }
    if (collected.length + result.users.length > expectedTotal) {
      throw new Error("Admin user page exceeds reported total");
    }
    if (
      result.users.length < pageSize &&
      collected.length + result.users.length < expectedTotal
    ) {
      throw new Error("Admin user page ended before reported total");
    }

    for (const user of result.users) {
      assertFilterableUser(user);
      if (seen.has(user.user_id)) {
        throw new Error("Duplicate admin user while applying filter");
      }
      seen.add(user.user_id);
      collected.push(user);
    }

    if (collected.length === expectedTotal) return collected;
  }
}

export function buildFilteredAdminUsersPage(
  allUsers: AdminUser[],
  filter: AdminUserFilter,
  page: number,
  pageSize: number,
): { users: AdminUser[]; total: number } {
  const filtered = allUsers.filter((user) =>
    matchesAdminUserFilter(user, filter),
  );
  const start = page * pageSize;
  return { users: filtered.slice(start, start + pageSize), total: filtered.length };
}
