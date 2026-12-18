import type {
  AdminUser,
  AdminUserListResult,
} from "@/core/admin/services/AdminUserService";

/**
 * Estado honesto da lista de usuários do admin.
 *
 * A Edge `admin-list-users` pagina no servidor (page/pageSize/search) e
 * devolve `total` do conjunto buscado, mas NÃO filtra por
 * verificado/suspenso/admin: esses filtros e contadores só enxergam a
 * página atual. Erro/loading sem dados não viram "0 usuários", total
 * desconhecido não vira 0 nem 1 página, e página vazia fora do intervalo
 * não é apresentada como "nenhum usuário existe".
 */

export type AdminUserFilter = "all" | "verified" | "suspended" | "admin";

export const ADMIN_USER_FILTER_LABELS: Record<AdminUserFilter, string> = {
  all: "Todos",
  verified: "Verificados",
  suspended: "Suspensos",
  admin: "Admins",
};

/** Teto de caracteres da busca aplicado pela Edge (slice silencioso lá). */
export const ADMIN_USER_SEARCH_MAX_LENGTH = 64;

export function normalizeAdminUserSearch(search: string): string | undefined {
  const trimmed = search.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export function filterAdminUsers(
  users: AdminUser[],
  filter: AdminUserFilter,
): AdminUser[] {
  if (filter === "verified") {
    return users.filter((u) => u.primary_profile.verified);
  }
  if (filter === "suspended") {
    return users.filter((u) => u.primary_profile.is_suspended);
  }
  if (filter === "admin") {
    return users.filter((u) =>
      u.roles.some((r) => r === "admin" || r === "super_admin"),
    );
  }
  return users;
}

export interface AdminUserStats {
  /** Total do conjunto buscado; null quando desconhecido (erro/loading). */
  total: number | null;
  /** Contadores restritos à página atual; null quando sem dados. */
  verifiedOnPage: number | null;
  suspendedOnPage: number | null;
  adminsOnPage: number | null;
}

export type AdminUserListStateKind =
  | "loading"
  | "error"
  | "out-of-range"
  | "empty"
  | "filtered-empty"
  | "ready";

export interface AdminUserListState {
  kind: AdminUserListStateKind;
  stats: AdminUserStats;
  /** null quando o total é desconhecido — nunca fabricar 1 página. */
  totalPages: number | null;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
  /** Há erro de atualização mas dados anteriores seguem exibíveis. */
  staleWithError: boolean;
}

export function resolveAdminUserListState(params: {
  isLoading: boolean;
  hasError: boolean;
  data: AdminUserListResult | undefined;
  page: number;
  pageSize: number;
  /** "all" = sem filtro de página; qualquer outro valor = filtro ativo. */
  filter: string;
  filteredCount: number;
}): AdminUserListState {
  const { isLoading, hasError, data, page, pageSize, filter, filteredCount } =
    params;

  // Página > 0 vazia com total 0: a Edge deriva o total da primeira linha,
  // então fora do intervalo ela devolve total 0 fabricado. Tratar o total
  // como desconhecido em vez de afirmar "0 usuários".
  const totalUnknown =
    !data || (page > 0 && data.users.length === 0 && data.total === 0);
  const total = totalUnknown ? null : data.total;
  const totalPages =
    total === null ? null : Math.max(1, Math.ceil(total / pageSize));

  const stats: AdminUserStats = {
    total,
    verifiedOnPage: data
      ? filterAdminUsers(data.users, "verified").length
      : null,
    suspendedOnPage: data
      ? filterAdminUsers(data.users, "suspended").length
      : null,
    adminsOnPage: data ? filterAdminUsers(data.users, "admin").length : null,
  };

  const base = {
    stats,
    totalPages,
    hasNextPage: totalPages !== null && page < totalPages - 1,
    hasPreviousPage: page > 0,
    staleWithError: hasError && Boolean(data),
  };

  if (!data && isLoading) return { ...base, kind: "loading" };
  if (!data && hasError) return { ...base, kind: "error" };
  if (!data) return { ...base, kind: "loading" };

  const beyondRange =
    page > 0 &&
    (data.users.length === 0 ||
      (totalPages !== null &&
        page >= totalPages &&
        total !== null &&
        total > 0));
  if (beyondRange) return { ...base, kind: "out-of-range" };

  if (data.users.length === 0) return { ...base, kind: "empty" };
  if (filter !== "all" && filteredCount === 0) {
    return { ...base, kind: "filtered-empty" };
  }
  return { ...base, kind: "ready" };
}
