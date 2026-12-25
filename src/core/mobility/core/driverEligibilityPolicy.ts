/**
 * SSOT da elegibilidade operacional do motorista no cliente (onda 284B).
 *
 * Os tres portoes — aceite exclusivo (RideDispatchService), aceite de
 * oferta (MobilityOfferService) e go-online (DriverAvailabilityService) —
 * repetiam a mesma regra com uma assimetria fail-open: entrega exigia
 * `can_do_delivery === true`, mas corrida so bloqueava
 * `can_do_rides === false`, entao capacidade desconhecida (null, campo
 * ausente, leitura parcial) habilitava corrida. Suspensao nao lida tambem
 * virava "nao suspenso" na fonte de capacidades.
 *
 * Regra unica, fail-closed: capacidade/verificacao/CNH/assinatura so
 * existem provadas (`=== true`); suspensao so esta afastada provada
 * (`=== false`). Desconhecido bloqueia com codigo proprio, nunca habilita
 * nem afirma o fato contrario. O servidor (broker/RPC atomica) continua a
 * autoridade final; isto e o precheck honesto do cliente.
 */

export type DriverEligibilityMode = "ride" | "motoboy";

export interface DriverEligibilityCapabilities {
  is_verified?: boolean | null;
  is_suspended?: boolean | null;
  subscription_active?: boolean | null;
  can_do_delivery?: boolean | null;
  can_do_rides?: boolean | null;
  license_currently_valid?: boolean | null;
}

export type DriverEligibilityBlock =
  | "suspended"
  | "suspension_unknown"
  | "not_verified"
  | "license_not_valid"
  | "subscription_inactive"
  | "cannot_do_delivery"
  | "cannot_do_rides";

export interface DriverEligibilityOptions {
  /** Sem modo, nenhuma capacidade e exigida nem inventada. */
  mode?: DriverEligibilityMode | null;
  requiresVerification?: boolean;
  requiresSubscription?: boolean;
}

export function resolveDriverEligibilityBlocks(
  capabilities: DriverEligibilityCapabilities,
  options: DriverEligibilityOptions = {},
): DriverEligibilityBlock[] {
  const blocks: DriverEligibilityBlock[] = [];

  if (capabilities.is_suspended === true) blocks.push("suspended");
  else if (capabilities.is_suspended !== false) blocks.push("suspension_unknown");

  if (
    options.requiresVerification !== false &&
    capabilities.is_verified !== true
  ) {
    blocks.push("not_verified");
  }
  if (capabilities.license_currently_valid !== true) {
    blocks.push("license_not_valid");
  }
  if (
    options.requiresSubscription !== false &&
    capabilities.subscription_active !== true
  ) {
    blocks.push("subscription_inactive");
  }
  if (options.mode === "motoboy" && capabilities.can_do_delivery !== true) {
    blocks.push("cannot_do_delivery");
  }
  if (options.mode === "ride" && capabilities.can_do_rides !== true) {
    blocks.push("cannot_do_rides");
  }

  return blocks;
}
