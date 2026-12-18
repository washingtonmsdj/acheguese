import { describe, expect, it } from "vitest";
import type { AdminUser } from "@/core/admin/services/AdminUserService";
import {
  ALL_PROFILE_TYPES,
  adminUsersEmptyMessage,
  filterAdminUsers,
  hasActiveAdminUserFilters,
} from "./AdminUsuarios.model";
import {
  ADMIN_ROLE_OPTIONS,
  ALL_ROLES_FILTER,
  ALL_STATUS_FILTER,
  adminRolesEmptyMessage,
  roleLabel,
} from "./AdminRoles.model";

function user(overrides: Partial<AdminUser> = {}): AdminUser {
  const profile = {
    id: "p1", profile_type: "personal", name: "Ana", username: "ana",
    avatar_url: null, public_neighborhood: null, public_city: null,
    verified: true, is_active: true, is_suspended: false,
    suspended_until: null, suspension_reason: null, reputation: 0,
    created_at: "2026-01-01T00:00:00Z",
  };
  return {
    user_id: "u1", email: "ana@example.com", phone: "",
    created_at: profile.created_at, last_sign_in_at: null,
    email_confirmed: true, primary_profile: profile,
    profiles: [profile], roles: ["user"], ...overrides,
  };
}

describe("AdminUsuarios filtros", () => {
  const unverified = user({
    user_id: "u2", email_confirmed: false, roles: ["moderator"],
    primary_profile: { ...user().primary_profile, verified: false, is_active: false },
  });
  const business = user({
    user_id: "u3", roles: ["super_admin"],
    profiles: [
      user().primary_profile,
      { ...user().primary_profile, id: "p2", profile_type: "business" },
    ],
  });
  const users = [user(), unverified, business];

  it("filtra status restantes", () => {
    expect(filterAdminUsers(users, "unverified", ALL_PROFILE_TYPES).map((u) => u.user_id)).toEqual(["u2"]);
    expect(filterAdminUsers(users, "inactive", ALL_PROFILE_TYPES).map((u) => u.user_id)).toEqual(["u2"]);
    expect(filterAdminUsers(users, "email_unconfirmed", ALL_PROFILE_TYPES).map((u) => u.user_id)).toEqual(["u2"]);
    expect(filterAdminUsers(users, "moderator", ALL_PROFILE_TYPES).map((u) => u.user_id)).toEqual(["u2"]);
    expect(filterAdminUsers(users, "admin", ALL_PROFILE_TYPES).map((u) => u.user_id)).toEqual(["u3"]);
    expect(filterAdminUsers(users, "multi_profile", ALL_PROFILE_TYPES).map((u) => u.user_id)).toEqual(["u3"]);
  });

  it("combina status AND tipo de perfil (qualquer perfil)", () => {
    expect(filterAdminUsers(users, "all", "business").map((u) => u.user_id)).toEqual(["u3"]);
    expect(filterAdminUsers(users, "unverified", "business")).toEqual([]);
  });

  it("vazio distingue filtro, busca e base vazia", () => {
    expect(adminUsersEmptyMessage({ search: "", status: "admin", profileType: ALL_PROFILE_TYPES, pageUserCount: 3 }))
      .toContain("desta página");
    expect(adminUsersEmptyMessage({ search: "zzz", status: "all", profileType: ALL_PROFILE_TYPES, pageUserCount: 0 }))
      .toContain('"zzz"');
    expect(adminUsersEmptyMessage({ search: "", status: "all", profileType: ALL_PROFILE_TYPES, pageUserCount: 0 }))
      .toBe("Nenhum usuário cadastrado");
    expect(hasActiveAdminUserFilters("", "all", ALL_PROFILE_TYPES)).toBe(false);
    expect(hasActiveAdminUserFilters("", "admin", ALL_PROFILE_TYPES)).toBe(true);
  });
});

describe("AdminRoles filtros", () => {
  it("opções cobrem todo o SSOT de roles, sem value vazio", () => {
    expect(ADMIN_ROLE_OPTIONS.map((o) => o.value)).toEqual([
      ALL_ROLES_FILTER, "super_admin", "admin", "moderator",
      "business_owner", "driver", "user",
    ]);
    expect(ADMIN_ROLE_OPTIONS.every((o) => o.value !== "")).toBe(true);
    expect(roleLabel("super_admin")).toBe("Super Administrador");
    expect(roleLabel("desconhecido")).toBe("desconhecido");
  });

  it("vazio distingue filtro de base vazia", () => {
    expect(adminRolesEmptyMessage({ search: "", role: ALL_ROLES_FILTER, status: ALL_STATUS_FILTER }))
      .toBe("Nenhum role cadastrado");
    expect(adminRolesEmptyMessage({ search: "", role: "admin", status: ALL_STATUS_FILTER }))
      .toContain("filtros");
    expect(adminRolesEmptyMessage({ search: "", role: ALL_ROLES_FILTER, status: "inactive" }))
      .toContain("filtros");
  });
});
