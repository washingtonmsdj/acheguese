import { invokeSupabaseBroker } from "@/core/infrastructure/edge-functions/edgeFunctionBroker";
import { supabase } from "@/integrations/supabase";
import type { Database, Tables } from "@/integrations/supabase";
import { logger } from "@/shared/utils/logger";
import { buildSafeOrILikeFilter } from "@/shared/utils/sqlSanitization";

type ErrorLike = { message?: string | null; code?: string | null } | null;

type QueryPayload<TRow> = {
  data: TRow[] | null;
  error: ErrorLike;
  count?: number | null;
};

type TableClient<TRow> = PromiseLike<QueryPayload<TRow>> & {
  select(
    columns?: string,
    options?: { count?: "exact"; head?: boolean },
  ): TableClient<TRow>;
  eq(column: string, value: unknown): TableClient<TRow>;
  or(filters: string): TableClient<TRow>;
  not(column: string, operator: string, value: unknown): TableClient<TRow>;
  gte(column: string, value: unknown): TableClient<TRow>;
  lte(column: string, value: unknown): TableClient<TRow>;
  order(column: string, options?: { ascending: boolean }): TableClient<TRow>;
  range(from: number, to: number): TableClient<TRow>;
};

type AdminRolesDbClient = {
  from<TRow = Record<string, unknown>>(table: string): TableClient<TRow>;
};

const db = supabase as unknown as AdminRolesDbClient;

const AGGREGATE_PAGE_SIZE = 1000;

// Onda 19: pagina com `.range()` ate esgotar o conjunto — sem o
// teto silencioso de 1000 linhas de uma consulta unica do
// PostgREST. Erro em qualquer pagina devolve null e cada metodo
// lanca (erro != vazio: lista vazia so quando a leitura conclui
// sem linhas) — nada de numero/lista parcial disfarcado de completo.
async function fetchAllRoleRows<TRow>(
  buildQuery: () => TableClient<TRow>,
): Promise<TRow[] | null> {
  const rows: TRow[] = [];
  let from = 0;

  for (;;) {
    const { data, error } = await buildQuery().range(
      from,
      from + AGGREGATE_PAGE_SIZE - 1,
    );
    if (error) return null;

    const page = data ?? [];
    rows.push(...page);
    if (page.length < AGGREGATE_PAGE_SIZE) return rows;
    from += AGGREGATE_PAGE_SIZE;
  }
}

type AppRole = Database["public"]["Enums"]["app_role"];
type UserRoleRow = Tables<"user_roles">;
type RoleHistoryRow = Tables<"role_history">;

type UserSummary = {
  id: string;
  email: string | null;
};

type UserRoleWithRelationsRow = UserRoleRow & {
  user?: UserSummary | readonly UserSummary[] | null;
  granter?: UserSummary | readonly UserSummary[] | null;
};

type AdminRoleMutationAction = "grantRole" | "revokeRole" | "renewRole";

type AdminRoleMutationAck = {
  action: AdminRoleMutationAction;
  userId: string;
  role: string;
  roleRecordId: string;
  expiresAt?: string | null;
};

export interface UserRole {
  id: string;
  user_id: string;
  role: string;
  granted_by?: string;
  granted_at: string;
  expires_at?: string;
  is_active: boolean;
}

/**
 * Janela SSOT de "expirando": role ativo cujo `expires_at` cai em
 * [agora, agora + 7 dias]. Card, badge da aba e lista da aba
 * "Expirando" consomem esta mesma janela — já-expirado é
 * `expiredRoles`, nunca "expirando nos próximos 7 dias".
 */
export const ROLE_EXPIRING_WINDOW_DAYS = 7;

export interface RoleStats {
  totalRoles: number;
  activeRoles: number;
  /** Já vencidos (`expires_at` no passado), ativos ou não. */
  expiredRoles: number;
  /** Ativos vencendo dentro de ROLE_EXPIRING_WINDOW_DAYS. */
  expiringRoles: number;
  byRole: Record<string, number>;
  recentGrants: number;
}

export interface RoleHistory {
  id: string;
  user_id: string;
  role: string;
  action: "granted" | "revoked" | "expired";
  granted_by?: string;
  granted_at: string;
  revoked_at?: string;
  expires_at?: string;
  reason?: string;
}

function isUserSummaryArray(
  value: UserRoleWithRelationsRow["user"] | UserRoleWithRelationsRow["granter"],
): value is readonly UserSummary[] {
  return Array.isArray(value);
}

function normalizeUserRelation(
  value: UserRoleWithRelationsRow["user"] | UserRoleWithRelationsRow["granter"],
): UserSummary | null {
  if (isUserSummaryArray(value)) return value[0] ?? null;
  return value ?? null;
}

function mapUserRole(row: UserRoleRow): UserRole {
  return {
    id: row.id,
    user_id: row.user_id,
    role: row.role,
    granted_by: row.granted_by ?? undefined,
    granted_at: row.granted_at,
    expires_at: row.expires_at ?? undefined,
    is_active: row.is_active,
  };
}

function mapRoleHistory(row: RoleHistoryRow): RoleHistory {
  return {
    id: row.id,
    user_id: row.user_id,
    role: row.role,
    action: row.action as RoleHistory["action"],
    granted_by: row.performed_by ?? undefined,
    granted_at: row.performed_at,
    revoked_at: undefined,
    expires_at: undefined,
    reason: row.reason ?? undefined,
  };
}

function parseCommandedExpiry(
  value: string | undefined,
  field: "expiresAt" | "newExpiresAt",
): number | null {
  if (value === undefined) return null;
  const time = Date.parse(value);
  if (!Number.isFinite(time)) {
    throw new Error(`Invalid ${field} for admin role mutation`);
  }
  return time;
}

/**
 * O ack do broker ecoa a expiracao gravada (`expiresAt`, null = permanente).
 * Sucesso so com o eco exato do comandado: temporario comandado com ack
 * permanente (ou vice-versa) e divergencia, nao sucesso — o admin nao pode
 * sair achando que concedeu prazo quando o role ficou permanente.
 */
function assertExpiryAck(
  ackExpiresAt: string | null | undefined,
  commandedTime: number | null,
): void {
  if (commandedTime === null) {
    if (ackExpiresAt !== null) {
      throw new Error("Invalid admin role mutation acknowledgement");
    }
    return;
  }
  const ackTime =
    typeof ackExpiresAt === "string" ? Date.parse(ackExpiresAt) : Number.NaN;
  if (!Number.isFinite(ackTime) || ackTime !== commandedTime) {
    throw new Error("Invalid admin role mutation acknowledgement");
  }
}

async function mutateRole(
  action: AdminRoleMutationAction,
  params: Record<string, unknown>,
): Promise<AdminRoleMutationAck> {
  const result = await invokeSupabaseBroker<
    AdminRoleMutationAck,
    AdminRoleMutationAction
  >({
    action,
    functionName: "admin-role-rpc",
    noDataMessage: "Admin role broker returned no data",
    params,
    serviceName: "AdminRolesService",
  });

  if (
    result.action !== action ||
    result.userId !== params.userId ||
    result.role !== params.role ||
    typeof result.roleRecordId !== "string" ||
    !result.roleRecordId
  ) {
    throw new Error("Invalid admin role mutation acknowledgement");
  }

  return result;
}

/**
 * Administrative owner for role inventory, lifecycle and history.
 *
 * Reads remain subject to the table's administrative RLS. Every mutation is
 * routed through `admin-role-rpc`, where the administrative actor is derived
 * from the JWT and `requireSuperAdmin` enforces the shared MFA/AAL2 policy.
 * Browser input never supplies `granted_by`/`revoked_by` authority.
 */
class AdminRolesServiceClass {
  async getRolesList(): Promise<UserRole[]> {
    try {
      const data = await fetchAllRoleRows<UserRoleRow>(() =>
        db
          .from<UserRoleRow>("user_roles")
          .select("*")
          .order("granted_at", { ascending: false })
          .order("id", { ascending: false }),
      );

      if (!data) throw new Error("AdminRolesService.getRolesList: falha ao ler os papeis");
      return data.map(mapUserRole);
    } catch (error) {
      logger.error("AdminRolesService.getRolesList", error as Error);
      throw error;
    }
  }

  async getStats(): Promise<RoleStats> {
    try {
      const data = await fetchAllRoleRows<UserRoleRow>(() =>
        db
          .from<UserRoleRow>("user_roles")
          .select("*")
          .order("id", { ascending: true }),
      );
      if (!data) throw new Error("AdminRolesService.getStats: falha ao ler os papeis");

      const roles = data;
      const now = new Date();
      const last7Days = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
      const expiringUntil = new Date(
        now.getTime() + ROLE_EXPIRING_WINDOW_DAYS * 24 * 60 * 60 * 1000,
      );

      const stats: RoleStats = {
        totalRoles: roles.length,
        activeRoles: roles.filter((role) => role.is_active).length,
        expiredRoles: roles.filter(
          (role) => Boolean(role.expires_at && new Date(role.expires_at) < now),
        ).length,
        expiringRoles: roles.filter((role) => {
          if (!role.is_active || !role.expires_at) return false;
          const expiresAt = new Date(role.expires_at);
          return expiresAt >= now && expiresAt <= expiringUntil;
        }).length,
        byRole: {},
        recentGrants: roles.filter(
          (role) => new Date(role.granted_at) > last7Days,
        ).length,
      };

      for (const role of roles) {
        stats.byRole[role.role] = (stats.byRole[role.role] ?? 0) + 1;
      }

      return stats;
    } catch (error) {
      logger.error("AdminRolesService.getStats", error as Error);
      throw error;
    }
  }

  async getAllRoles(
    params: {
      page?: number;
      limit?: number;
      search?: string;
      role?: string;
      isActive?: boolean;
    } = {},
  ) {
    try {
      const { page = 1, limit = 20, search, role, isActive } = params;

      let query = db.from<UserRoleWithRelationsRow>("user_roles").select(
        `
          *,
          user:auth.users!user_id(
            id,
            email
          ),
          granter:auth.users!granted_by(
            id,
            email
          )
        `,
        { count: "exact" },
      );

      if (search) {
        const searchFilter = buildSafeOrILikeFilter(["user.email"], search);
        if (searchFilter) query = query.or(searchFilter);
      }
      if (role) query = query.eq("role", role);
      if (isActive !== undefined) query = query.eq("is_active", isActive);

      const from = (page - 1) * limit;
      const to = from + limit - 1;
      const { data, error, count } = await query
        .range(from, to)
        .order("granted_at", { ascending: false });

      if (error) throw error;

      return {
        data: (data ?? []).map((row) => ({
          ...mapUserRole(row),
          user: normalizeUserRelation(row.user),
          granter: normalizeUserRelation(row.granter),
        })),
        count: count ?? 0,
        page,
        limit,
        totalPages: Math.ceil((count ?? 0) / limit),
      };
    } catch (error) {
      logger.error("AdminRolesService.getAllRoles", error as Error, params);
      throw error;
    }
  }

  async grantRole(params: {
    userId: string;
    role: string;
    expiresAt?: string;
    reason?: string;
  }): Promise<boolean> {
    try {
      const commandedExpiry = parseCommandedExpiry(params.expiresAt, "expiresAt");
      const result = await mutateRole("grantRole", {
        userId: params.userId,
        role: params.role,
        expiresAt:
          commandedExpiry === null
            ? null
            : new Date(commandedExpiry).toISOString(),
        reason: params.reason ?? null,
      });
      assertExpiryAck(result.expiresAt, commandedExpiry);
      return true;
    } catch (error) {
      logger.error("AdminRolesService.grantRole", error as Error, {
        userId: params.userId,
        role: params.role,
      });
      throw error;
    }
  }

  async revokeRole(params: {
    userId: string;
    role: string;
    reason?: string;
  }): Promise<boolean> {
    try {
      await mutateRole("revokeRole", {
        userId: params.userId,
        role: params.role,
        reason: params.reason ?? null,
      });
      return true;
    } catch (error) {
      logger.error("AdminRolesService.revokeRole", error as Error, {
        userId: params.userId,
        role: params.role,
      });
      throw error;
    }
  }

  async getUserRoleHistory(userId: string): Promise<RoleHistory[]> {
    try {
      const data = await fetchAllRoleRows<RoleHistoryRow>(() =>
        db
          .from<RoleHistoryRow>("role_history")
          .select("*")
          .eq("user_id", userId)
          .order("performed_at", { ascending: false })
          .order("id", { ascending: false }),
      );

      if (!data) throw new Error("AdminRolesService.getUserRoleHistory: falha ao ler o historico");
      return data.map(mapRoleHistory);
    } catch (error) {
      logger.error("AdminRolesService.getUserRoleHistory", error as Error, {
        userId,
      });
      throw error;
    }
  }

  async getExpiringRoles(daysAhead = ROLE_EXPIRING_WINDOW_DAYS) {
    // Janela inválida é erro de chamada, não "nenhum expirando":
    // sem esta guarda, NaN/negativo gerava data inválida/passada e
    // a lista voltava vazia como se a leitura tivesse concluído.
    if (!Number.isFinite(daysAhead) || daysAhead <= 0) {
      throw new RangeError(
        `AdminRolesService.getExpiringRoles: daysAhead deve ser positivo, recebido ${daysAhead}`,
      );
    }
    try {
      const now = new Date();
      const futureDate = new Date(
        now.getTime() + daysAhead * 24 * 60 * 60 * 1000,
      );

      const data = await fetchAllRoleRows<UserRoleWithRelationsRow>(() =>
        db
          .from<UserRoleWithRelationsRow>("user_roles")
          .select(
            `
          *,
          user:auth.users!user_id(
            id,
            email
          )
        `,
          )
          .eq("is_active", true)
          .not("expires_at", "is", null)
          // Piso da janela: sem ele, todo role já vencido (mesmo há
          // anos) entrava em "expirando nos próximos N dias".
          .gte("expires_at", now.toISOString())
          .lte("expires_at", futureDate.toISOString())
          .order("expires_at", { ascending: true })
          .order("id", { ascending: true }),
      );

      if (!data) throw new Error("AdminRolesService.getExpiringRoles: falha ao ler os papeis");

      return data.map((row) => ({
        ...mapUserRole(row),
        user: normalizeUserRelation(row.user),
      }));
    } catch (error) {
      // Erro ≠ vazio: a UI distingue falha de "nenhum expirando".
      logger.error("AdminRolesService.getExpiringRoles", error as Error, {
        daysAhead,
      });
      throw error;
    }
  }

  async renewRole(params: {
    userId: string;
    role: string;
    newExpiresAt: string;
  }): Promise<boolean> {
    try {
      const commandedExpiry = parseCommandedExpiry(
        params.newExpiresAt,
        "newExpiresAt",
      );
      if (commandedExpiry === null) {
        throw new Error("Invalid newExpiresAt for admin role mutation");
      }
      const result = await mutateRole("renewRole", {
        userId: params.userId,
        role: params.role,
        newExpiresAt: new Date(commandedExpiry).toISOString(),
      });
      assertExpiryAck(result.expiresAt, commandedExpiry);
      return true;
    } catch (error) {
      logger.error("AdminRolesService.renewRole", error as Error, {
        userId: params.userId,
        role: params.role,
      });
      throw error;
    }
  }

  async getUsersByRole(role: string) {
    try {
      const data = await fetchAllRoleRows<UserRoleWithRelationsRow>(() =>
        db
          .from<UserRoleWithRelationsRow>("user_roles")
          .select(
            `
          *,
          user:auth.users!user_id(
            id,
            email
          )
        `,
          )
          .eq("role", role)
          .eq("is_active", true)
          .order("id", { ascending: true }),
      );

      if (!data) throw new Error("AdminRolesService.getUsersByRole: falha ao ler os papeis");

      return data.map((row) => ({
        ...mapUserRole(row),
        user: normalizeUserRelation(row.user),
      }));
    } catch (error) {
      logger.error("AdminRolesService.getUsersByRole", error as Error, { role });
      throw error;
    }
  }
}

export const adminRolesService = new AdminRolesServiceClass();
