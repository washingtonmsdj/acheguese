import type { ProfileRole } from "../services/multi-profile/types";

const KNOWN_ROLES: ReadonlySet<string> = new Set(["owner", "admin", "member"]);

/** A linha vem de RPC com cast: role fora do contrato não é provada. */
export function isKnownProfileRole(role: unknown): role is ProfileRole {
  return typeof role === "string" && KNOWN_ROLES.has(role);
}

export function getProfileMemberRoleLabel(role: unknown): string {
  switch (role) {
    case "owner":
      return "Proprietário";
    case "admin":
      return "Gestor";
    case "member":
      return "Membro";
    default:
      return "Acesso não reconhecido";
  }
}

function trimmedOrNull(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

export function getProfileMemberDisplayName(member: {
  display_name?: unknown;
  email?: unknown;
}): string {
  return (
    trimmedOrNull(member.display_name) ??
    trimmedOrNull(member.email) ??
    "Pessoa da equipe"
  );
}

export function getProfileMemberEmail(member: { email?: unknown }): string | null {
  return trimmedOrNull(member.email);
}

/**
 * Data de entrada só quando provada: texto inválido e dia de calendário
 * inexistente (ex.: 2026-02-31, que o Date rolaria para março) viram
 * ausência declarada, nunca "Invalid Date" nem data inventada.
 */
export function formatProfileMemberJoinedAt(value: unknown): string | null {
  const text = trimmedOrNull(value);
  if (!text) return null;

  const isoDay = /^(\d{4})-(\d{2})-(\d{2})(?:[T ]|$)/.exec(text);
  if (isoDay) {
    const [, year, month, day] = isoDay;
    const probe = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
    if (
      probe.getUTCFullYear() !== Number(year) ||
      probe.getUTCMonth() !== Number(month) - 1 ||
      probe.getUTCDate() !== Number(day)
    ) {
      return null;
    }
  }

  const date = new Date(text);
  if (!Number.isFinite(date.getTime())) return null;
  return date.toLocaleDateString("pt-BR");
}
