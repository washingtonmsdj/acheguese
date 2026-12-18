import {
  ADMIN_PROFILE_PERMISSION_GOVERNANCE_STATUS,
} from '@/core/admin/config/profile-governance';
import { buildBusinessPremiumUrl } from '@/core/business/utils/businessPublicUrls';

import type {
  AdminProfileIdentityIssue,
  AdminProfileIdentitySubscriptionSummary,
  AdminProfileIdentityRoleSummary,
  AdminProfileLinkedEntitySummary,
  RawRecord,
} from './AdminProfileGovernanceTypes';

export function normalizeText(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const normalized = value.trim();
  return normalized.length > 0 ? normalized : null;
}

export function requiredText(value: unknown, fallback: string): string {
  return normalizeText(value) ?? fallback;
}

// Onda 344A: estado de governanca so e afirmado quando o campo e
// boolean provado. Ausente/nulo/fora do contrato = desconhecido
// (null), nunca "publico"/"ativo" por omissao nem "suspenso"/
// "verificado" por Boolean("false").
export function resolveProfileVerified(profile: RawRecord): boolean | null {
  return normalizeBoolean(profile.verified ?? profile.is_verified);
}

export function resolveProfileVisibility(profile: RawRecord): boolean | null {
  return normalizeBoolean(profile.is_public);
}

export function resolveProfileSuspended(profile: RawRecord): boolean | null {
  return normalizeBoolean(profile.is_suspended ?? profile.suspended);
}

export function resolveProfileActive(profile: RawRecord): boolean | null {
  return normalizeBoolean(profile.is_active);
}

export function unique<T>(values: T[]): T[] {
  return [...new Set(values)];
}

// Roles válidos chegam como nomes (string[]); entrada fora do contrato
// não vira "member" nem é aparada até virar um role real.
export function buildAdminRoleSummaries(
  roles: readonly unknown[],
): AdminProfileIdentityRoleSummary[] {
  const proven = roles.filter(
    (role): role is string =>
      typeof role === 'string' && role.length > 0 && role.trim() === role,
  );
  return unique(proven).map((role) => ({ role }));
}

export function normalizeBoolean(value: unknown): boolean | null {
  return typeof value === 'boolean' ? value : null;
}

// Numero provado: numero finito ou string numerica bem-formada (coluna
// numeric do PostgREST). null/vazio/booleano nao viram 0/1 inventados.
export function normalizeNumber(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === 'string') {
    // Decimal bem-formado sem regex de quantificador aninhado (lint de
    // seguranca): sinal opcional, digitos, fracao opcional com digitos.
    const text = value.trim();
    const unsigned = text.startsWith('-') ? text.slice(1) : text;
    const [integer, fraction, ...rest] = unsigned.split('.');
    const digits = (part: string | undefined): boolean =>
      part !== undefined &&
      part.length > 0 &&
      [...part].every((char) => char >= '0' && char <= '9');
    if (rest.length === 0 && digits(integer) && (fraction === undefined || digits(fraction))) {
      const parsed = Number(text);
      return Number.isFinite(parsed) ? parsed : null;
    }
  }
  return null;
}

// Contagem provada: inteiro >= 0; resto e desconhecido (null), nao 0.
export function normalizeCount(value: unknown): number | null {
  const parsed = normalizeNumber(value);
  return parsed !== null && Number.isInteger(parsed) && parsed >= 0
    ? parsed
    : null;
}

export function createCountMap(
  rows: RawRecord[] | null | undefined,
): Map<string, number> {
  const map = new Map<string, number>();

  for (const row of rows ?? []) {
    const rawId = row.profile_id;
    if (typeof rawId !== 'string' || rawId.trim().length === 0) continue;
    map.set(rawId, (map.get(rawId) ?? 0) + 1);
  }

  return map;
}

function triStateLabel(
  value: unknown,
  whenTrue: string,
  whenFalse: string,
  whenUnknown: string,
): string {
  const normalized = normalizeBoolean(value);
  if (normalized === true) return whenTrue;
  if (normalized === false) return whenFalse;
  return whenUnknown;
}

function locationIdLabel(value: unknown): string {
  if (normalizeText(value)) return 'com location_id';
  if (value === null) return 'sem location_id';
  return 'location_id desconhecido';
}

export function buildLinkedEntities(payload: {
  business?: RawRecord | null;
  professional?: RawRecord | null;
  driver?: RawRecord | null;
}): AdminProfileLinkedEntitySummary[] {
  const entities: AdminProfileLinkedEntitySummary[] = [];

  if (payload.business) {
    const row = payload.business;
    const businessSlug = normalizeText(row.slug);
    const status = normalizeText(row.status) ?? 'unknown';
    entities.push({
      kind: 'business',
      id: requiredText(row.id, 'business'),
      title: normalizeText(row.business_name) ?? 'Empresa sem nome',
      subtitle: normalizeText(row.category),
      status,
      verified: normalizeBoolean(row.is_verified),
      // URL publica so com status active provado: slug sozinho nao prova pagina no ar.
      publicUrl:
        businessSlug && status === ADMIN_PROFILE_PERMISSION_GOVERNANCE_STATUS.ACTIVE
          ? buildBusinessPremiumUrl(businessSlug)
          : null,
      metadata: [
        triStateLabel(row.is_premium, 'premium', 'standard', 'premium desconhecido'),
        locationIdLabel(row.location_id),
      ],
    });
  }

  if (payload.professional) {
    const row = payload.professional;
    entities.push({
      kind: 'professional',
      id: requiredText(row.id, 'professional'),
      title:
        normalizeText(row.professional_name) ??
        normalizeText(row.profession) ??
        'Profissional sem nome',
      subtitle:
        normalizeText(row.profession) ??
        normalizeText(row.service_category) ??
        null,
      status: triStateLabel(
        row.is_accepting_clients,
        'accepting_clients',
        'paused',
        'unknown',
      ),
      verified: normalizeBoolean(row.is_verified),
      publicUrl: null,
      metadata: [
        triStateLabel(row.accepts_remote, 'aceita remoto', 'presencial', 'remoto desconhecido'),
        locationIdLabel(row.location_id),
      ],
    });
  }

  if (payload.driver) {
    const row = payload.driver;
    const vehicleType = normalizeText(row.vehicle_type);
    entities.push({
      kind: 'driver',
      id: requiredText(row.id, 'driver'),
      title: 'Perfil de motorista',
      subtitle: vehicleType ? `Veiculo: ${vehicleType}` : null,
      status: triStateLabel(row.is_online, 'online', 'offline', 'unknown'),
      verified:
        normalizeBoolean(row.is_verified) ?? normalizeBoolean(row.documents_verified),
      publicUrl: null,
      metadata: [
        triStateLabel(
          row.subscription_active,
          'assinatura ativa',
          'sem assinatura',
          'assinatura desconhecida',
        ),
        triStateLabel(
          row.is_available,
          'disponivel',
          'indisponivel',
          'disponibilidade desconhecida',
        ),
      ],
    });
  }

  return entities;
}

export function buildIdentityIssues(payload: {
  profile: RawRecord;
  accountProfileCount: number;
  hasNotificationSettings: boolean;
}): AdminProfileIdentityIssue[] {
  const issues: AdminProfileIdentityIssue[] = [];
  const { profile, accountProfileCount, hasNotificationSettings } = payload;
  const username = normalizeText(profile.username);

  if (resolveProfileVisibility(profile) === true && !username) {
    issues.push('public_without_username');
  }

  if (
    resolveProfileVisibility(profile) === true &&
    resolveProfileVerified(profile) === false
  ) {
    issues.push('public_unverified');
  }

  if (resolveProfileSuspended(profile) === true) {
    issues.push('suspended');
  }

  if (profile.is_active === false) {
    issues.push('inactive');
  }

  if (accountProfileCount > 1) {
    issues.push('multi_profile');
  }

  if (!hasNotificationSettings) {
    issues.push('missing_preferences');
  }

  return issues;
}

export function subscriptionActiveLabel(active: boolean | null): string {
  if (active === true) return 'assinatura ativa';
  if (active === false) return 'assinatura inativa';
  return 'assinatura: estado desconhecido';
}

/**
 * Resumo da assinatura do detalhe: só afirma o provado. Campo ausente ou
 * fora do contrato é desconhecido (null) — nunca ativo/basic/0 inventados.
 */
export function buildAdminSubscriptionSummary(
  row: RawRecord | null | undefined,
): AdminProfileIdentitySubscriptionSummary | null {
  if (!row) return null;
  const amount = row.amount_cents;
  return {
    id: normalizeText(row.id),
    planType: normalizeText(row.plan_type),
    status: normalizeText(row.status),
    active: normalizeBoolean(row.active),
    startedAt: normalizeText(row.started_at),
    expiresAt: normalizeText(row.expires_at),
    amountCents:
      typeof amount === 'number' && Number.isInteger(amount) && amount >= 0
        ? amount
        : null,
  };
}
