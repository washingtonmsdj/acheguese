import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  isDeliveryProofAssertable,
  resolveAssertableEtaMinutes,
  resolveProvenDeliveryProof,
} from "@/core/mobility/delivery/proof-of-delivery/deliveryProofPolicy";
import { resolveOrderDeliveryTrackingView } from "@/core/mobility/delivery/services/orderDeliveryTrackingView";
import type { OrderDeliveryLinkRide } from "@/core/mobility/delivery/services/OrderDeliveryLinkReadService";

const proven = { code: " 1042 ", signed_at: "2026-09-11T12:46:00.000Z" };

describe("prova de entrega afirmavel por estado (onda280)", () => {
  it("so delivered/completed com campo provado afirmam comprovante", () => {
    expect(isDeliveryProofAssertable("delivered", proven)).toBe(true);
    expect(isDeliveryProofAssertable("completed", { photo_url: "x" })).toBe(true);
    for (const status of [
      "requested",
      "searching_driver",
      "driver_assigned",
      "driver_accepted",
      "driver_arriving",
      "pickup_confirmed",
      "in_delivery",
      "cancelled",
      "cancelled_by_driver",
      "failed",
      "em_analise",
      null,
      undefined,
    ]) {
      expect(isDeliveryProofAssertable(status, proven)).toBe(false);
    }
  });

  it("presenca bruta nao prova: vazio, signed_at sozinho, branco, sujo", () => {
    for (const dirty of [
      null,
      undefined,
      {},
      { signed_at: "2026-09-11T12:46:00.000Z" },
      { code: "   " },
      { code: 1042 },
      { code: "1042", video_url: "x" },
      { observation: "a".repeat(1001) },
      "1042",
      [{ code: "1042" }],
    ]) {
      expect(resolveProvenDeliveryProof(dirty)).toBeNull();
      expect(isDeliveryProofAssertable("completed", dirty)).toBe(false);
    }
  });

  it("campo provado e aparado; signed_at invalido nao e exibido nem invalida a prova", () => {
    expect(resolveProvenDeliveryProof(proven)).toEqual({
      code: "1042",
      signed_at: "2026-09-11T12:46:00.000Z",
    });
    expect(
      resolveProvenDeliveryProof({ code: "1042", signed_at: "ontem" }),
    ).toEqual({ code: "1042" });
  });

  it("view de tracking nao afirma comprovante fora do estado valido", () => {
    const ride = (over: Record<string, unknown>) =>
      ({
        id: "ride-1",
        status: "in_delivery",
        ride_mode: "motoboy",
        driver_profile_id: "driver-1",
        origin: "Loja",
        destination: "Cliente",
        proof_of_delivery: proven,
        final_price: 12.5,
        suggested_price: 10,
        created_at: "2026-12-12T10:00:00.000Z",
        ...over,
      }) as unknown as OrderDeliveryLinkRide;
    expect(resolveOrderDeliveryTrackingView(ride({}))?.hasProofOfDelivery).toBe(false);
    expect(
      resolveOrderDeliveryTrackingView(ride({ status: "cancelled" }))
        ?.hasProofOfDelivery,
    ).toBe(false);
    expect(
      resolveOrderDeliveryTrackingView(
        ride({ status: "completed", proof_of_delivery: {} }),
      )?.hasProofOfDelivery,
    ).toBe(false);
    expect(
      resolveOrderDeliveryTrackingView(ride({ status: "completed" }))
        ?.hasProofOfDelivery,
    ).toBe(true);
  });

  it("ETA afirmavel: so inteiro positivo finito", () => {
    expect(resolveAssertableEtaMinutes(20)).toBe(20);
    for (const dirty of [0, -5, 20.5, Number.NaN, Infinity, "20", null]) {
      expect(resolveAssertableEtaMinutes(dirty)).toBeNull();
    }
  });

  it("fiacao: prova nao promove estado, ETA sem metadata, escrita sem signed_at do cliente", () => {
    const surface = readFileSync(
      "src/modules/business/gastronomy/pages/OrderTrackingSurface.tsx",
      "utf8",
    );
    expect(surface).not.toContain("||\n    order.proof_of_delivery");
    expect(surface).toContain("resolveProvenDeliveryProof(order.proof_of_delivery)");
    expect(surface).not.toContain("delivery_estimate_label");
    expect(surface).not.toContain("delivery_estimate_note");
    expect(surface).toContain('state === "in_delivery" && estimatedMinutes !== null');

    const ssot = readFileSync(
      "src/core/mobility/delivery/services/OrderDeliverySSOTService.ts",
      "utf8",
    );
    expect(ssot).not.toContain("signed_at: proof.signed_at ?? new Date()");
    expect(ssot).toContain("sanitizeProofOfDelivery(rest)");
    expect(ssot).toContain("normalizeProofInput(input.proof, true)");
  });
});
