import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import {
  RIDE_RATING_COMMENT_MAX_LENGTH,
  assertValidRideRating,
  assertValidRideSubRating,
  sanitizeRideRatingComment,
} from "../rideRating";

const rpcMock = vi.fn();
vi.mock("@/integrations/supabase", () => ({
  supabase: { rpc: (...args: unknown[]) => rpcMock(...args) },
}));

import { RideRatingService } from "../RideRatingService";

describe("portao de escrita da avaliacao de corrida (onda44)", () => {
  it("nota principal: inteiros de 1 a 5 passam identicos", () => {
    for (const value of [1, 2, 3, 4, 5]) {
      expect(assertValidRideRating(value)).toBe(value);
    }
  });

  it("nota principal: 0, 6, fracionaria, NaN, infinita, texto e ausente sao recusados", () => {
    for (const value of [0, 6, -1, 3.5, Number.NaN, Number.POSITIVE_INFINITY, "5", null, undefined]) {
      expect(() => assertValidRideRating(value)).toThrow(/Nota da corrida invalida/);
    }
  });

  it("sub-nota: ausencia vira null; inteiro valido passa; suja e recusada com o rotulo", () => {
    expect(assertValidRideSubRating(null, "comportamento")).toBeNull();
    expect(assertValidRideSubRating(undefined, "comportamento")).toBeNull();
    expect(assertValidRideSubRating(4, "pontualidade")).toBe(4);
    expect(() => assertValidRideSubRating(0, "pagamento")).toThrow(/Nota de pagamento invalida/);
    expect(() => assertValidRideSubRating(Number.NaN, "comportamento")).toThrow(/Nota de comportamento invalida/);
  });

  it("comentario: trim, branco vira ausencia, teto de 600 apos o trim", () => {
    expect(sanitizeRideRatingComment(null)).toBeNull();
    expect(sanitizeRideRatingComment(undefined)).toBeNull();
    expect(sanitizeRideRatingComment("   ")).toBeNull();
    expect(sanitizeRideRatingComment("  otima corrida  ")).toBe("otima corrida");
    expect(sanitizeRideRatingComment("a".repeat(RIDE_RATING_COMMENT_MAX_LENGTH))).toHaveLength(600);
    expect(() => sanitizeRideRatingComment("a".repeat(RIDE_RATING_COMMENT_MAX_LENGTH + 1))).toThrow(/muito longo/);
    expect(() => sanitizeRideRatingComment(42)).toThrow(/invalido/);
  });
});

describe("RideRatingService.upsert pelo portao (onda44)", () => {
  beforeEach(() => {
    rpcMock.mockReset();
    rpcMock.mockResolvedValue({
      data: { ratingId: "rating-1", trustEventId: "event-1" },
      error: null,
    });
  });

  it("envia pra RPC so valores julgados (comentario saneado, sub-notas normalizadas)", async () => {
    const result = await RideRatingService.upsert({
      rideId: "ride-1",
      rating: 5,
      comment: "  muito bom  ",
      behaviorRating: 4,
      punctualityRating: undefined,
      paymentRating: null,
    });
    expect(result).toEqual({ ratingId: "rating-1", trustEventId: "event-1" });
    expect(rpcMock).toHaveBeenCalledWith("submit_ride_rating", {
      p_ride_id: "ride-1",
      p_rating: 5,
      p_comment: "muito bom",
      p_behavior_rating: 4,
      p_punctuality_rating: null,
      p_payment_rating: null,
    });
  });

  it("nota NaN (o clamp dos chamadores nao a salva) nunca chega na RPC", async () => {
    await expect(
      RideRatingService.upsert({ rideId: "ride-1", rating: Number.NaN }),
    ).rejects.toThrow(/Nota da corrida invalida/);
    expect(rpcMock).not.toHaveBeenCalled();
  });

  it("sub-nota fora da faixa e comentario gigante tambem nao chegam na RPC", async () => {
    await expect(
      RideRatingService.upsert({ rideId: "ride-1", rating: 3, behaviorRating: 9 }),
    ).rejects.toThrow(/Nota de comportamento invalida/);
    await expect(
      RideRatingService.upsert({
        rideId: "ride-1",
        rating: 3,
        comment: "a".repeat(RIDE_RATING_COMMENT_MAX_LENGTH + 1),
      }),
    ).rejects.toThrow(/muito longo/);
    expect(rpcMock).not.toHaveBeenCalled();
  });

  it("fiacao: o servico importa o juiz unico e nao repassa os campos crus", () => {
    const source = readFileSync(
      "src/core/mobility/services/RideRatingService.ts",
      "utf8",
    );
    expect(source).toContain('from "./rideRating"');
    expect(source).toContain("assertValidRideRating(input.rating)");
    expect(source).toContain("sanitizeRideRatingComment(input.comment)");
    expect(source).not.toContain("p_rating: input.rating");
    expect(source).not.toContain("input.comment?.trim()");
  });
});
