import { RolloutSource, RolloutStatus } from "@/core/rollout/types";
import type { EffectiveRollout } from "@/core/rollout/types";
import type {
  OperationalTable,
  OperationalTableResult,
} from "@/modules/admin/services";

/**
 * Estado honesto dos controles de mobilidade do AdminOperacoes.
 *
 * `getMobilityRolloutForLocation` devolve `null` quando a leitura falha
 * (o serviço engole o erro) e o rollout efetivo sempre existe numa leitura
 * bem-sucedida (inclusive com fonte "default"). Logo, `null` com localização
 * ativa é leitura indisponível — nunca "Desligado". O mesmo vale para o
 * motoboy: derivar de uma segunda leitura que devolve `true` por padrão em
 * erro inventava "Ativo". A fonte única é o próprio rollout efetivo
 * (status + config.motoboy_enabled), com o mesmo padrão do serviço
 * (ausente/não-boolean => habilitado) só quando a leitura é real.
 */
export type MobilityControlsState =
  | { kind: "unknown"; reason: "no-location" | "read-failed" }
  | {
      kind: "ready";
      moduleEnabled: boolean;
      motoboyEnabled: boolean;
      source: RolloutSource;
    };

export function deriveMobilityControls(
  rollout: EffectiveRollout | null | undefined,
  hasActiveLocation: boolean,
): MobilityControlsState {
  if (!hasActiveLocation) {
    return { kind: "unknown", reason: "no-location" };
  }
  if (
    !rollout ||
    (rollout.status !== RolloutStatus.ACTIVE &&
      rollout.status !== RolloutStatus.INACTIVE)
  ) {
    return { kind: "unknown", reason: "read-failed" };
  }

  const rawMotoboy =
    rollout.config && typeof rollout.config === "object"
      ? rollout.config.motoboy_enabled
      : undefined;

  return {
    kind: "ready",
    moduleEnabled: rollout.status === RolloutStatus.ACTIVE,
    motoboyEnabled: typeof rawMotoboy === "boolean" ? rawMotoboy : true,
    source: rollout.source,
  };
}

export interface OperationalTablesSummary {
  /** Todas as tabelas esperadas foram verificadas exatamente uma vez. */
  complete: boolean;
  checked: number;
  expectedTotal: number;
  okRequired: number;
  expectedRequired: number;
  /** Obrigatórias verificadas e não-ok (desconhecidas não contam aqui). */
  failingRequired: number;
  checkedOptional: number;
  expectedOptional: number;
  /**
   * "ready" só com diagnóstico completo e todas as obrigatórias ok;
   * "blocked" com falha obrigatória conhecida; senão "unknown"
   * (erro/vazio/truncado nunca vira prontidão validada nem 0 pendências).
   */
  readiness: "ready" | "blocked" | "unknown";
}

export function summarizeOperationalTables(
  results: OperationalTableResult[],
  expected: OperationalTable[],
): OperationalTablesSummary {
  const expectedNames = new Set(expected.map((item) => item.table));
  const seen = new Set<string>();
  let duplicated = false;
  for (const item of results) {
    if (seen.has(item.table) || !expectedNames.has(item.table)) {
      duplicated = true;
    }
    seen.add(item.table);
  }

  const complete =
    !duplicated &&
    results.length === expected.length &&
    expected.every((item) => seen.has(item.table));

  const expectedRequired = expected.filter((item) => item.required).length;
  const expectedOptional = expected.length - expectedRequired;
  const okRequired = results.filter(
    (item) => item.required && item.state === "ok",
  ).length;
  const failingRequired = results.filter(
    (item) => item.required && item.state !== "ok",
  ).length;
  const checkedOptional = results.filter((item) => !item.required).length;

  const readiness =
    failingRequired > 0
      ? "blocked"
      : complete && okRequired === expectedRequired
        ? "ready"
        : "unknown";

  return {
    complete,
    checked: results.length,
    expectedTotal: expected.length,
    okRequired,
    expectedRequired,
    failingRequired,
    checkedOptional,
    expectedOptional,
    readiness,
  };
}
