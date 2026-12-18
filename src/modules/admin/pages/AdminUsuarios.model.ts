import type { AdminUser } from "@/core/admin/services/AdminUserService";

/**
 * Filtros da lista de usuários. A Edge Function `admin-list-users` só
 * aceita page/pageSize/search (sem filtro server-side), então com filtro
 * ativo a página lê a busca inteira (collectAllAdminUsers) e aplica estes
 * predicados sobre o conjunto completo — nunca só sobre a página exibida.
 */
export type AdminUserStatusFilter =
  | "all"
  | "verified"
  | "unverified"
  | "suspended"
  | "inactive"
  | "email_unconfirmed"
  | "admin"
  | "moderator"
  | "multi_profile";

export const ADMIN_USER_STATUS_OPTIONS: {
  value: AdminUserStatusFilter;
  label: string;
}[] = [
  { value: "all", label: "Todos" },
  { value: "verified", label: "Verificados" },
  { value: "unverified", label: "Não verificados" },
  { value: "suspended", label: "Suspensos" },
  { value: "inactive", label: "Inativos" },
  { value: "email_unconfirmed", label: "Email não confirmado" },
  { value: "admin", label: "Admins" },
  { value: "moderator", label: "Moderadores" },
  { value: "multi_profile", label: "Múltiplos perfis" },
];

export const ALL_PROFILE_TYPES = "__all_profile_types" as const;
export type AdminUserProfileTypeFilter = string;

export const ADMIN_USER_PROFILE_TYPE_OPTIONS: { value: string; label: string }[] = [
  { value: ALL_PROFILE_TYPES, label: "Todos os tipos de perfil" },
  { value: "personal", label: "Pessoal" },
  { value: "driver", label: "Motorista" },
  { value: "business", label: "Empresa" },
  { value: "professional", label: "Profissional" },
  { value: "community", label: "Comunidade" },
];

export function matchesAdminUserStatus(
  user: AdminUser,
  filter: AdminUserStatusFilter,
): boolean {
  const primary = user.primary_profile;
  switch (filter) {
    case "verified":
      return primary.verified;
    case "unverified":
      return !primary.verified;
    case "suspended":
      return primary.is_suspended;
    case "inactive":
      return !primary.is_active;
    case "email_unconfirmed":
      return !user.email_confirmed;
    case "admin":
      return user.roles.some((role) => role === "admin" || role === "super_admin");
    case "moderator":
      return user.roles.includes("moderator");
    case "multi_profile":
      return user.profiles.length > 1;
    case "all":
      return true;
  }
}

export function filterAdminUsers(
  users: readonly AdminUser[],
  status: AdminUserStatusFilter,
  profileType: AdminUserProfileTypeFilter,
): AdminUser[] {
  return users.filter(
    (user) =>
      matchesAdminUserStatus(user, status) &&
      (profileType === ALL_PROFILE_TYPES ||
        user.profiles.some((profile) => profile.profile_type === profileType)),
  );
}

export function hasActiveAdminUserFilters(
  search: string,
  status: AdminUserStatusFilter,
  profileType: AdminUserProfileTypeFilter,
): boolean {
  return search.trim() !== "" || status !== "all" || profileType !== ALL_PROFILE_TYPES;
}

/** Vazio ≠ erro ≠ filtro sem resultado: cada estado tem mensagem própria. */
export function adminUsersEmptyMessage(params: {
  search: string;
  status: AdminUserStatusFilter;
  profileType: AdminUserProfileTypeFilter;
  pageUserCount: number;
}): string {
  if (params.pageUserCount > 0) {
    return "Nenhum usuário desta página corresponde aos filtros selecionados";
  }
  if (params.search.trim() !== "") {
    return `Nenhum usuário encontrado para "${params.search.trim()}"`;
  }
  return "Nenhum usuário cadastrado";
}
