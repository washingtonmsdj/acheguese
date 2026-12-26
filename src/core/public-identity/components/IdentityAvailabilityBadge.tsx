/**
 * IdentityAvailabilityBadge
 * Badge de status de disponibilidade de identificador público.
 * Consome AvailabilityResult - sem lógica de validação própria.
 */

import { CheckCircle, XCircle, AlertCircle, Loader2 } from 'lucide-react';
import type { AvailabilityResult } from '@/core/public-identity/domain/types';
import { IDENTITY_MESSAGES } from '@/core/public-identity/domain/messages';

interface IdentityAvailabilityBadgeProps {
  result: AvailabilityResult | null;
  isChecking: boolean;
}

const STATUS_CONFIG = {
  available: {
    icon: CheckCircle,
    className: 'text-territory-success',
    label: (r: AvailabilityResult) => r.message ?? IDENTITY_MESSAGES.available,
  },
  taken: {
    icon: XCircle,
    className: 'text-destructive',
    label: (r: AvailabilityResult) =>
      r.suggestion
        ? `${r.message ?? IDENTITY_MESSAGES.taken} - ${IDENTITY_MESSAGES.suggestion_prefix}: ${r.suggestion}`
        : (r.message ?? IDENTITY_MESSAGES.taken),
  },
  reserved: {
    icon: AlertCircle,
    className: 'text-warning',
    label: (r: AvailabilityResult) =>
      r.suggestion
        ? `${IDENTITY_MESSAGES.reserved} - ${IDENTITY_MESSAGES.suggestion_prefix}: ${r.suggestion}`
        : IDENTITY_MESSAGES.reserved,
  },
  invalid: {
    icon: XCircle,
    className: 'text-destructive',
    label: (r: AvailabilityResult) => r.message ?? IDENTITY_MESSAGES.invalid_format,
  },
  cooldown_blocked: {
    icon: AlertCircle,
    className: 'text-warning',
    label: () => IDENTITY_MESSAGES.cooldown_blocked,
  },
  error: {
    icon: AlertCircle,
    className: 'text-warning',
    label: (r: AvailabilityResult) => r.message ?? IDENTITY_MESSAGES.infra_error,
  },
} as const;

export function IdentityAvailabilityBadge({
  result,
  isChecking,
}: IdentityAvailabilityBadgeProps) {
  if (isChecking) {
    return (
      <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" />
        {IDENTITY_MESSAGES.checking}
      </span>
    );
  }

  if (!result) return null;

  const config = STATUS_CONFIG[result.status];
  const Icon = config.icon;

  return (
    <span
      className={`flex items-center gap-1.5 text-sm ${config.className}`}
      role="status"
      aria-live="polite"
    >
      <Icon className="h-4 w-4" aria-hidden="true" />
      {config.label(result)}
    </span>
  );
}

