import {
  getRoleHierarchy,
  getRoleLabel,
  type AppRole,
} from "@/core/authorization/types/roles.types";

/** Sentinelas: o Radix Select proíbe SelectItem com value="". */
export const ALL_ROLES_FILTER = "__all_roles" as const;
export const ALL_STATUS_FILTER = "__all_status" as const;

export type AdminRoleFilter = AppRole | typeof ALL_ROLES_FILTER;
export type AdminRoleStatusFilter = "active" | "inactive" | typeof ALL_STATUS_FILTER;

/** Opções derivadas do SSOT de roles — nunca uma lista paralela na página. */
export const ADMIN_ROLE_OPTIONS: { value: AdminRoleFilter; label: string }[] = [
  { value: ALL_ROLES_FILTER, label: "Todos" },
  ...getRoleHierarchy().map((role) => ({ value: role, label: getRoleLabel(role) })),
];

export const ADMIN_ROLE_STATUS_OPTIONS: {
  value: AdminRoleStatusFilter;
  label: string;
}[] = [
  { value: ALL_STATUS_FILTER, label: "Todos os status" },
  { value: "active", label: "Ativos" },
  { value: "inactive", label: "Inativos" },
];

export function roleLabel(role: string): string {
  return (getRoleHierarchy() as string[]).includes(role)
    ? getRoleLabel(role as AppRole)
    : role;
}

export function hasActiveAdminRoleFilters(params: {
  search: string;
  role: AdminRoleFilter;
  status: AdminRoleStatusFilter;
}): boolean {
  return (
    params.search.trim() !== "" ||
    params.role !== ALL_ROLES_FILTER ||
    params.status !== ALL_STATUS_FILTER
  );
}

/** Vazio ≠ erro ≠ filtro sem resultado. */
export function adminRolesEmptyMessage(params: {
  search: string;
  role: AdminRoleFilter;
  status: AdminRoleStatusFilter;
}): string {
  return hasActiveAdminRoleFilters(params)
    ? "Nenhum role corresponde aos filtros selecionados"
    : "Nenhum role cadastrado";
}
