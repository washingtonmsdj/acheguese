import { isValidUUID } from "@/shared/utils/validation";
import {
  ADMIN_ROLE_MAX_EXPIRY_DAYS,
  ADMIN_ROLE_MAX_REASON_LENGTH,
} from "@/core/admin/constants/roleGrantLimits";

/**
 * Contrato do formulário "Conceder Role" (AdminRoles).
 *
 * Espelha a validação do backend existente (`admin-role-rpc`:
 * APP_ROLES, UUID do alvo, expiração futura opcional, motivo
 * opcional de até 500 caracteres) para a UI falhar antes da
 * chamada — o backend continua sendo a autoridade (super_admin
 * + MFA/AAL2, ator derivado do JWT).
 */
export const GRANTABLE_ROLES = [
  { value: "super_admin", label: "Super Admin" },
  { value: "admin", label: "Admin" },
  { value: "moderator", label: "Moderador" },
  { value: "business_owner", label: "Dono de empresa" },
  { value: "driver", label: "Motorista" },
  { value: "user", label: "Usuário" },
] as const;

export type GrantableRole = (typeof GRANTABLE_ROLES)[number]["value"];

export interface GrantRoleForm {
  userId: string;
  role: string;
  /** Vazio = sem expiração. */
  expiresInDays: string;
  reason: string;
}

export interface GrantRoleInput {
  userId: string;
  role: GrantableRole;
  expiresAt?: string;
  reason?: string;
}

export type GrantRoleBuildResult =
  | { ok: true; value: GrantRoleInput }
  | { ok: false; error: string };


export function buildGrantRoleInput(
  form: GrantRoleForm,
  now: Date = new Date(),
): GrantRoleBuildResult {
  const userId = form.userId.trim();
  if (!isValidUUID(userId)) {
    return { ok: false, error: "Informe o ID do usuário (UUID válido)" };
  }

  const role = GRANTABLE_ROLES.find((option) => option.value === form.role);
  if (!role) {
    return { ok: false, error: "Selecione o role a conceder" };
  }

  let expiresAt: string | undefined;
  const daysText = form.expiresInDays.trim();
  if (daysText) {
    const days = Number(daysText);
    if (!Number.isInteger(days) || days <= 0 || days > ADMIN_ROLE_MAX_EXPIRY_DAYS) {
      return {
        ok: false,
        error: `Informe um prazo valido entre 1 e ${ADMIN_ROLE_MAX_EXPIRY_DAYS} dias, ou deixe vazio`,
      };
    }
    const expiry = new Date(now);
    expiry.setDate(expiry.getDate() + days);
    expiresAt = expiry.toISOString();
  }

  const reason = form.reason.trim();
  if (reason.length > ADMIN_ROLE_MAX_REASON_LENGTH) {
    return {
      ok: false,
      error: `Motivo deve ter no máximo ${ADMIN_ROLE_MAX_REASON_LENGTH} caracteres`,
    };
  }

  return {
    ok: true,
    value: {
      userId,
      role: role.value,
      ...(expiresAt ? { expiresAt } : {}),
      ...(reason ? { reason } : {}),
    },
  };
}
