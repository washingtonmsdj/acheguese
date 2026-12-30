import { describe, expect, it } from "vitest";
import { ModuleKey, RolloutSource, RolloutStatus } from "@/core/rollout/types";
import type { EffectiveRollout } from "@/core/rollout/types";
import type {
  OperationalTable,
  OperationalTableResult,
} from "@/modules/admin/services";
import {
  deriveMobilityControls,
  summarizeOperationalTables,
} from "../AdminOperacoes.model";

function rollout(overrides: Partial<EffectiveRollout> = {}): EffectiveRollout {
  return {
    module_key: ModuleKey.MOBILITY,
    location_id: "loc-1",
    status: RolloutStatus.ACTIVE,
    config: { motoboy_enabled: false },
    source: RolloutSource.LOCAL,
    inherited_from: null,
    ...overrides,
  };
}

const EXPECTED: OperationalTable[] = [
  { table: "a", label: "A", required: true },
  { table: "b", label: "B", required: true },
  { table: "c", label: "C", required: false },
];

function result(
  table: string,
  required: boolean,
  state: OperationalTableResult["state"],
): OperationalTableResult {
  return { table, label: table, required, state, detail: null };
}

describe("AdminOperacoes onda326 — controles de mobilidade honestos", () => {
  it("leitura falha (rollout null) é desconhecida, nunca Desligado/Ativo inventado", () => {
    expect(deriveMobilityControls(null, true)).toEqual({
      kind: "unknown",
      reason: "read-failed",
    });
    expect(deriveMobilityControls(undefined, true).kind).toBe("unknown");
  });

  it("sem localização ativa é desconhecido, não desligado", () => {
    expect(deriveMobilityControls(null, false)).toEqual({
      kind: "unknown",
      reason: "no-location",
    });
  });

  it("status fora do contrato é leitura inválida", () => {
    const bogus = rollout({
      status: "paused" as EffectiveRollout["status"],
    });
    expect(deriveMobilityControls(bogus, true).kind).toBe("unknown");
  });

  it("leitura real deriva módulo e motoboy da mesma fonte (rollout efetivo)", () => {
    expect(deriveMobilityControls(rollout(), true)).toEqual({
      kind: "ready",
      moduleEnabled: true,
      motoboyEnabled: false,
      source: RolloutSource.LOCAL,
    });
    expect(
      deriveMobilityControls(
        rollout({
          status: RolloutStatus.INACTIVE,
          config: { motoboy_enabled: true },
          source: RolloutSource.DEFAULT,
        }),
        true,
      ),
    ).toMatchObject({ kind: "ready", moduleEnabled: false, motoboyEnabled: true });
  });

  it("motoboy ausente/não-boolean usa o padrão do serviço só em leitura real", () => {
    expect(
      deriveMobilityControls(rollout({ config: null }), true),
    ).toMatchObject({ motoboyEnabled: true });
    expect(
      deriveMobilityControls(
        rollout({ config: { motoboy_enabled: "false" } }),
        true,
      ),
    ).toMatchObject({ motoboyEnabled: true });
  });
});

describe("AdminOperacoes onda326 — diagnóstico de tabelas honesto", () => {
  it("erro/vazio não vira 0/0 com 0 pendências nem prontidão validada", () => {
    const summary = summarizeOperationalTables([], EXPECTED);
    expect(summary.complete).toBe(false);
    expect(summary.readiness).toBe("unknown");
    expect(summary.expectedRequired).toBe(2);
    expect(summary.failingRequired).toBe(0);
  });

  it("diagnóstico truncado (só ok parciais) não valida prontidão", () => {
    const summary = summarizeOperationalTables(
      [result("a", true, "ok"), result("c", false, "ok")],
      EXPECTED,
    );
    expect(summary.complete).toBe(false);
    expect(summary.readiness).toBe("unknown");
    expect(summary.checked).toBe(2);
    expect(summary.expectedTotal).toBe(3);
  });

  it("duplicado/desconhecido invalida a completude", () => {
    const summary = summarizeOperationalTables(
      [result("a", true, "ok"), result("a", true, "ok"), result("b", true, "ok")],
      EXPECTED,
    );
    expect(summary.complete).toBe(false);
    expect(summary.readiness).toBe("unknown");
  });

  it("falha obrigatória conhecida bloqueia mesmo com diagnóstico incompleto", () => {
    const summary = summarizeOperationalTables(
      [result("a", true, "missing")],
      EXPECTED,
    );
    expect(summary.readiness).toBe("blocked");
    expect(summary.failingRequired).toBe(1);
  });

  it("completo com obrigatórias ok é ready; opcional ausente não bloqueia", () => {
    const summary = summarizeOperationalTables(
      [
        result("a", true, "ok"),
        result("b", true, "ok"),
        result("c", false, "missing"),
      ],
      EXPECTED,
    );
    expect(summary).toMatchObject({
      complete: true,
      readiness: "ready",
      okRequired: 2,
      expectedRequired: 2,
      checkedOptional: 1,
      expectedOptional: 1,
    });
  });
});
