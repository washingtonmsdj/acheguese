import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import {
  PROOF_OF_DELIVERY_CODE_MAX_LENGTH,
  PROOF_OF_DELIVERY_OBSERVATION_MAX_LENGTH,
  PROOF_OF_DELIVERY_PHOTO_URL_MAX_LENGTH,
  TRANSITION_REASON_MAX_LENGTH,
  sanitizeProofOfDelivery,
  sanitizeTransitionReason,
} from "../rideTransitionInput";

const brokerMock = vi.fn();
vi.mock("@/core/infrastructure/edge-functions/edgeFunctionBroker", () => ({
  invokeSupabaseBroker: (...args: unknown[]) => brokerMock(...args),
}));

import { MobilityRpcService } from "../MobilityRpcService";

const RIDE_ID = "123e4567-e89b-12d3-a456-426614174000";
const ACTOR_ID = "123e4567-e89b-12d3-a456-426614174001";

describe("portao das transicoes operacionais — puros: motivo (onda48)", () => {
  it("ausencia e branco viram ausencia; texto presente e aparado", () => {
    expect(sanitizeTransitionReason(undefined)).toBeUndefined();
    expect(sanitizeTransitionReason(null)).toBeUndefined();
    expect(sanitizeTransitionReason("")).toBeUndefined();
    expect(sanitizeTransitionReason("   ")).toBeUndefined();
    expect(sanitizeTransitionReason("  passageiro cancelou  ")).toBe("passageiro cancelou");
  });

  it("teto do broker: 1000 passa, 1001 recusa em PT; tipo errado recusa", () => {
    expect(sanitizeTransitionReason("a".repeat(TRANSITION_REASON_MAX_LENGTH))).toHaveLength(1000);
    expect(() => sanitizeTransitionReason("a".repeat(TRANSITION_REASON_MAX_LENGTH + 1))).toThrow(
      /Motivo da transição excede o limite de 1000 caracteres/,
    );
    for (const value of [42, true, {}, []]) {
      expect(() => sanitizeTransitionReason(value)).toThrow(/Motivo da transição inválido/);
    }
  });
});

describe("portao das transicoes operacionais — puros: prova de entrega (onda48)", () => {
  it("prova valida: campos aparados; vazio descartado; parcial vale", () => {
    expect(
      sanitizeProofOfDelivery({
        photo_url: "  https://exemplo.test/foto.jpg  ",
        code: " 1234 ",
        observation: "  entregue na portaria  ",
      }),
    ).toEqual({
      photo_url: "https://exemplo.test/foto.jpg",
      code: "1234",
      observation: "entregue na portaria",
    });
    expect(sanitizeProofOfDelivery({ code: "1234", observation: "   " })).toEqual({
      code: "1234",
    });
    expect(sanitizeProofOfDelivery({ observation: "sem foto nem codigo" })).toEqual({
      observation: "sem foto nem codigo",
    });
  });

  it("sem nenhum campo provado: recusa em PT (ausente, vazio, nao-objeto)", () => {
    for (const value of [undefined, null, {}, { code: "   ", observation: "" }, "texto", []]) {
      expect(() => sanitizeProofOfDelivery(value)).toThrow(
        /Informe ao menos uma prova de entrega: foto, código ou observação/,
      );
    }
  });

  it("campo fora do contrato e tipo errado: recusa em PT", () => {
    expect(() => sanitizeProofOfDelivery({ code: "1", video_url: "x" })).toThrow(
      /Prova de entrega contém campo não suportado: video_url/,
    );
    expect(() => sanitizeProofOfDelivery({ code: 42 })).toThrow(/Código da entrega inválida/);
    expect(() => sanitizeProofOfDelivery({ photo_url: true })).toThrow(
      /Foto da entrega inválida/,
    );
  });

  it("tetos da RPC vigente por campo: no limite passa, um acima recusa", () => {
    expect(
      sanitizeProofOfDelivery({ photo_url: "a".repeat(PROOF_OF_DELIVERY_PHOTO_URL_MAX_LENGTH) }),
    ).toEqual({ photo_url: "a".repeat(2048) });
    expect(() =>
      sanitizeProofOfDelivery({
        photo_url: "a".repeat(PROOF_OF_DELIVERY_PHOTO_URL_MAX_LENGTH + 1),
      }),
    ).toThrow(/Foto da entrega excede o limite de 2048 caracteres/);
    expect(
      sanitizeProofOfDelivery({ code: "a".repeat(PROOF_OF_DELIVERY_CODE_MAX_LENGTH) }),
    ).toEqual({ code: "a".repeat(128) });
    expect(() =>
      sanitizeProofOfDelivery({ code: "a".repeat(PROOF_OF_DELIVERY_CODE_MAX_LENGTH + 1) }),
    ).toThrow(/Código da entrega excede o limite de 128 caracteres/);
    expect(
      sanitizeProofOfDelivery({
        observation: "a".repeat(PROOF_OF_DELIVERY_OBSERVATION_MAX_LENGTH),
      }),
    ).toEqual({ observation: "a".repeat(1000) });
    expect(() =>
      sanitizeProofOfDelivery({
        observation: "a".repeat(PROOF_OF_DELIVERY_OBSERVATION_MAX_LENGTH + 1),
      }),
    ).toThrow(/Observação da entrega excede o limite de 1000 caracteres/);
  });
});

describe("portao das transicoes operacionais — comportamento (onda48)", () => {
  beforeEach(() => {
    brokerMock.mockReset();
    brokerMock.mockResolvedValue({ updated: true, ride_id: RIDE_ID });
  });

  function lastParams(): Record<string, unknown> {
    const call = brokerMock.mock.calls[0][0] as { params: Record<string, unknown> };
    return call.params;
  }

  it("transicao de corrida: broker recebe o motivo provado; sem motivo vai vazio", async () => {
    await MobilityRpcService.transitionRideState({
      rideId: RIDE_ID,
      expectedFromState: "driver_accepted",
      toState: "driver_arrived",
      actorProfileId: ACTOR_ID,
      reason: "  motorista chegou  ",
    });
    expect(brokerMock).toHaveBeenCalledTimes(1);
    expect(lastParams().reason).toBe("motorista chegou");

    brokerMock.mockClear();
    await MobilityRpcService.transitionRideState({
      rideId: RIDE_ID,
      expectedFromState: "driver_accepted",
      toState: "driver_arrived",
      actorProfileId: ACTOR_ID,
    });
    expect(lastParams().reason).toBe("");
  });

  it("motivo sujo nunca chama o broker: transicao, entrega e redespacho admin", async () => {
    const dirty = "a".repeat(TRANSITION_REASON_MAX_LENGTH + 1);
    await expect(
      MobilityRpcService.transitionRideState({
        rideId: RIDE_ID,
        expectedFromState: "searching_driver",
        toState: "cancelled_by_passenger",
        actorProfileId: ACTOR_ID,
        reason: dirty,
      }),
    ).rejects.toThrow(/Motivo da transição excede o limite/);
    await expect(
      MobilityRpcService.transitionDeliveryState({
        rideId: RIDE_ID,
        expectedFromState: "pickup_confirmed",
        command: "fail_delivery",
        actorProfileId: ACTOR_ID,
        reason: dirty,
      }),
    ).rejects.toThrow(/Motivo da transição excede o limite/);
    await expect(MobilityRpcService.adminRedispatch(RIDE_ID, dirty)).rejects.toThrow(
      /Motivo da transição excede o limite/,
    );
    expect(brokerMock).not.toHaveBeenCalled();
  });

  it("redespacho admin valido: broker recebe o motivo aparado", async () => {
    await MobilityRpcService.adminRedispatch(RIDE_ID, "  sem motorista na area  ");
    expect(brokerMock).toHaveBeenCalledTimes(1);
    expect(lastParams().reason).toBe("sem motorista na area");
  });

  it("confirm_delivery: broker recebe so a prova provada", async () => {
    await MobilityRpcService.transitionDeliveryState({
      rideId: RIDE_ID,
      expectedFromState: "in_delivery",
      command: "confirm_delivery",
      actorProfileId: ACTOR_ID,
      reason: "Delivery confirmed and completed",
      proofOfDelivery: { code: " 9876 ", observation: "   ", photo_url: undefined },
    });
    expect(brokerMock).toHaveBeenCalledTimes(1);
    expect(lastParams().proofOfDelivery).toEqual({ code: "9876" });
  });

  it("confirm_delivery com prova suja nunca chama o broker", async () => {
    const base = {
      rideId: RIDE_ID,
      expectedFromState: "in_delivery",
      command: "confirm_delivery" as const,
      actorProfileId: ACTOR_ID,
    };
    await expect(
      MobilityRpcService.transitionDeliveryState({ ...base, proofOfDelivery: {} }),
    ).rejects.toThrow(/Informe ao menos uma prova de entrega/);
    await expect(
      MobilityRpcService.transitionDeliveryState({ ...base }),
    ).rejects.toThrow(/Informe ao menos uma prova de entrega/);
    await expect(
      MobilityRpcService.transitionDeliveryState({
        ...base,
        proofOfDelivery: {
          observation: "a".repeat(PROOF_OF_DELIVERY_OBSERVATION_MAX_LENGTH + 1),
        },
      }),
    ).rejects.toThrow(/Observação da entrega excede o limite/);
    await expect(
      MobilityRpcService.transitionDeliveryState({
        ...base,
        proofOfDelivery: { code: "a".repeat(PROOF_OF_DELIVERY_CODE_MAX_LENGTH + 1) },
      }),
    ).rejects.toThrow(/Código da entrega excede o limite/);
    await expect(
      MobilityRpcService.transitionDeliveryState({
        ...base,
        proofOfDelivery: { photo_url: "a".repeat(PROOF_OF_DELIVERY_PHOTO_URL_MAX_LENGTH + 1) },
      }),
    ).rejects.toThrow(/Foto da entrega excede o limite/);
    await expect(
      MobilityRpcService.transitionDeliveryState({
        ...base,
        proofOfDelivery: { code: "1", video_url: "x" } as never,
      }),
    ).rejects.toThrow(/campo não suportado: video_url/);
    expect(brokerMock).not.toHaveBeenCalled();
  });

  it("fora do confirm_delivery a prova nao e julgada: confirm_pickup segue sem prova", async () => {
    await MobilityRpcService.transitionDeliveryState({
      rideId: RIDE_ID,
      expectedFromState: "driver_accepted",
      command: "confirm_pickup",
      actorProfileId: ACTOR_ID,
      reason: "  Pickup confirmed  ",
    });
    expect(brokerMock).toHaveBeenCalledTimes(1);
    expect(lastParams().proofOfDelivery).toBeNull();
    expect(lastParams().reason).toBe("Pickup confirmed");
  });
});

describe("portao das transicoes operacionais — fiacao e contrato (onda48)", () => {
  it("o cliente do broker julga motivo e prova antes de invocar", () => {
    const source = readFileSync("src/core/mobility/services/MobilityRpcService.ts", "utf8");
    expect(source).toContain('from "./rideTransitionInput"');
    expect(source.match(/sanitizeTransitionReason\(/g)).toHaveLength(3);
    expect(source).toContain("sanitizeProofOfDelivery(");
    expect(source).not.toContain("reason: input.reason ?? \"\"");
  });

  it("o orquestrador usa o motivo provado na transicao e na sincronizacao", () => {
    const source = readFileSync("src/core/mobility/core/RideOperationalService.ts", "utf8");
    expect(source).toContain("sanitizeTransitionReason(reason)");
    expect(source).toContain("const provenReason = sanitizeTransitionReason(reason);");
    const syncStart = source.indexOf("syncRideStatusToOrder({");
    expect(syncStart).toBeGreaterThanOrEqual(0);
    expect(source.slice(syncStart, syncStart + 200)).toContain("reason: provenReason");
  });

  it("os limites do juiz sao os do broker vigente (mobility-rpc)", () => {
    const broker = readFileSync("supabase/functions/mobility-rpc/index.ts", "utf8");
    expect(broker).toContain("const MAX_AUDIT_REASON_LENGTH = 1000;");
    expect(broker.match(/optionalAuditReason\(params\.reason\)/g)).toHaveLength(3);
    expect(broker).toContain("params.proofOfDelivery ?? params.proof_of_delivery");
  });

  it("os limites da prova sao os da RPC atomica vigente (base G70)", () => {
    const sql = readFileSync(
      "supabase/migrations/20260916113602_restore_atomic_delivery_completion_with_server_owned_price.sql",
      "utf8",
    ).replace(/\s+/g, " ");
    expect(sql).toContain("key_name NOT IN ('photo_url', 'code', 'observation')");
    expect(sql).toContain("proof_of_delivery requires at least one proof field");
    expect(sql).toContain("proof_of_delivery field is too long");
    expect(sql).toContain("p_proof_of_delivery->>'photo_url'), '')), 0) > 2048");
    expect(sql).toContain("p_proof_of_delivery->>'code'), '')), 0) > 128");
    expect(sql).toContain("p_proof_of_delivery->>'observation'), '')), 0) > 1000");
  });
});
