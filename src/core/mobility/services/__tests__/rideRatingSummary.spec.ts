import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import {
  resolveRideRatingCommandResult,
  resolveRideRatingSummary,
} from "../rideRating";

const rpcMock = vi.fn();
vi.mock("@/integrations/supabase", () => ({
  supabase: { rpc: (...args: unknown[]) => rpcMock(...args) },
}));

import { RideRatingService } from "../RideRatingService";

const PROFILE = "profile-1";

describe("barreira do resumo de avaliacoes (onda46)", () => {
  it("resumo legitimo passa identico; neutro 0/0 da RPC tambem", () => {
    expect(
      resolveRideRatingSummary(
        { profile_id: PROFILE, average_rating: 4.5, total_ratings: 12 },
        PROFILE,
      ),
    ).toEqual({ profileId: PROFILE, averageRating: 4.5, totalRatings: 12 });
    expect(
      resolveRideRatingSummary(
        { profile_id: PROFILE, average_rating: 0, total_ratings: 0 },
        PROFILE,
      ),
    ).toEqual({ profileId: PROFILE, averageRating: 0, totalRatings: 0 });
  });

  it("identidade divergente, ausente ou nao-string e recusada (nunca adotada nem presumida)", () => {
    for (const payload of [
      { profile_id: "outra-pessoa", average_rating: 5, total_ratings: 99 },
      { average_rating: 5, total_ratings: 99 },
      { profile_id: 42, average_rating: 5, total_ratings: 99 },
      { profile_id: "", average_rating: 0, total_ratings: 0 },
      null,
      [],
      "resumo",
    ]) {
      expect(() => resolveRideRatingSummary(payload, PROFILE)).toThrow(
        /indisponivel/,
      );
    }
    expect(() =>
      resolveRideRatingSummary(
        { profile_id: PROFILE, average_rating: 0, total_ratings: 0 },
        "  ",
      ),
    ).toThrow(/indisponivel/);
  });

  it("contagem so nasce numero inteiro >= 0: texto, booleano e fracionada viram ausencia", () => {
    for (const total of ["3", true, 2.5, -1, Number.NaN, null, undefined]) {
      expect(
        resolveRideRatingSummary(
          { profile_id: PROFILE, average_rating: 0, total_ratings: total },
          PROFILE,
        ).totalRatings,
      ).toBe(0);
    }
  });

  it("par media/contagem incoerente vira resumo neutro, nao reputacao pela metade", () => {
    // Media sem avaliacoes e avaliacoes com media impossivel (nota >= 1).
    expect(
      resolveRideRatingSummary(
        { profile_id: PROFILE, average_rating: 4.9, total_ratings: 0 },
        PROFILE,
      ),
    ).toEqual({ profileId: PROFILE, averageRating: 0, totalRatings: 0 });
    expect(
      resolveRideRatingSummary(
        { profile_id: PROFILE, average_rating: 99, total_ratings: 7 },
        PROFILE,
      ),
    ).toEqual({ profileId: PROFILE, averageRating: 0, totalRatings: 0 });
    expect(
      resolveRideRatingSummary(
        { profile_id: PROFILE, average_rating: "lixo", total_ratings: 7 },
        PROFILE,
      ),
    ).toEqual({ profileId: PROFILE, averageRating: 0, totalRatings: 0 });
  });

  it("campo fora da projecao nao nasce no resumo", () => {
    const summary = resolveRideRatingSummary(
      {
        profile_id: PROFILE,
        average_rating: 3,
        total_ratings: 2,
        is_admin: true,
        email: "x@y.z",
      },
      PROFILE,
    );
    expect(Object.keys(summary).sort()).toEqual([
      "averageRating",
      "profileId",
      "totalRatings",
    ]);
  });
});

describe("barreira do resultado do comando (onda46)", () => {
  it("ids provados passam identicos", () => {
    expect(
      resolveRideRatingCommandResult({
        ratingId: "rating-1",
        trustEventId: "event-1",
      }),
    ).toEqual({ ratingId: "rating-1", trustEventId: "event-1" });
  });

  it("id vazio, branco, ausente ou nao-string e recusado", () => {
    for (const payload of [
      { ratingId: "", trustEventId: "event-1" },
      { ratingId: "rating-1", trustEventId: "   " },
      { ratingId: "rating-1" },
      { ratingId: 1, trustEventId: "event-1" },
      null,
      [],
    ]) {
      expect(() => resolveRideRatingCommandResult(payload)).toThrow(
        /comando de avaliacao/,
      );
    }
  });
});

describe("RideRatingService pela barreira (onda46)", () => {
  beforeEach(() => rpcMock.mockReset());

  it("getSummary devolve o resumo julgado e recusa o de outra pessoa", async () => {
    rpcMock.mockResolvedValue({
      data: { profile_id: PROFILE, average_rating: 4.25, total_ratings: 8 },
      error: null,
    });
    await expect(RideRatingService.getSummary(PROFILE)).resolves.toEqual({
      profileId: PROFILE,
      averageRating: 4.25,
      totalRatings: 8,
    });
    expect(rpcMock).toHaveBeenCalledWith("get_ride_rating_summary", {
      p_profile_id: PROFILE,
    });

    rpcMock.mockResolvedValue({
      data: { profile_id: "outra-pessoa", average_rating: 5, total_ratings: 99 },
      error: null,
    });
    await expect(RideRatingService.getSummary(PROFILE)).rejects.toThrow(
      /indisponivel/,
    );
  });

  it("upsert com rideId vazio nao chega na RPC; resposta com id vazio e recusada", async () => {
    await expect(
      RideRatingService.upsert({ rideId: "  ", rating: 5 }),
    ).rejects.toThrow(/Corrida da avaliacao invalida/);
    expect(rpcMock).not.toHaveBeenCalled();

    rpcMock.mockResolvedValue({
      data: { ratingId: "", trustEventId: "event-1" },
      error: null,
    });
    await expect(
      RideRatingService.upsert({ rideId: "ride-1", rating: 5 }),
    ).rejects.toThrow(/incompleta/);
  });

  it("fiacao: servico nao julga inline nem coage contagem", () => {
    const source = readFileSync(
      "src/core/mobility/services/RideRatingService.ts",
      "utf8",
    );
    expect(source).toContain("resolveRideRatingSummary(data, profileId)");
    expect(source).toContain("resolveRideRatingCommandResult(data)");
    expect(source).toContain("assertValidRideRatingRideId(input.rideId)");
    expect(source).not.toContain("Number(summary.total_ratings)");
    expect(source).not.toContain("summary.profile_id");
    expect(source).not.toContain("as Record<string, unknown>");
  });
});
