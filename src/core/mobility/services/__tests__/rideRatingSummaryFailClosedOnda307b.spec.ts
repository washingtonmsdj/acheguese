import { beforeEach, describe, expect, it, vi } from "vitest";

const rpcMock = vi.fn();
vi.mock("@/integrations/supabase", () => ({
  supabase: { rpc: (...args: unknown[]) => rpcMock(...args) },
}));

import { RideRatingService } from "../RideRatingService";

describe("RideRatingService fail-closed (onda307b)", () => {
  beforeEach(() => rpcMock.mockReset());

  it("resumo valido passa identico; sem avaliacao provada e 0/0", async () => {
    rpcMock.mockResolvedValue({
      data: { profile_id: "profile-1", average_rating: 4.5, total_ratings: 2 },
      error: null,
    });
    await expect(RideRatingService.getSummary("profile-1")).resolves.toEqual({
      profileId: "profile-1",
      averageRating: 4.5,
      totalRatings: 2,
    });

    rpcMock.mockResolvedValue({
      data: { profile_id: "profile-1", average_rating: 0, total_ratings: 0 },
      error: null,
    });
    await expect(RideRatingService.getSummary("profile-1")).resolves.toEqual({
      profileId: "profile-1",
      averageRating: 0,
      totalRatings: 0,
    });
  });

  it("resumo de outro perfil ou sem identidade nao e reetiquetado", async () => {
    for (const data of [
      { profile_id: "profile-2", average_rating: 5, total_ratings: 9 },
      { average_rating: 5, total_ratings: 9 },
      { profile_id: "", average_rating: 5, total_ratings: 9 },
      { profile_id: 42, average_rating: 5, total_ratings: 9 },
    ]) {
      rpcMock.mockResolvedValue({ data, error: null });
      await expect(RideRatingService.getSummary("profile-1")).rejects.toThrow(
        /Resumo de avaliacoes/,
      );
    }
  });

  it("media/contagem fora do contrato nao viram zero afirmado", async () => {
    for (const data of [
      { profile_id: "profile-1", average_rating: 99, total_ratings: 2 },
      { profile_id: "profile-1", average_rating: "abc", total_ratings: 2 },
      { profile_id: "profile-1", average_rating: null, total_ratings: 2 },
      { profile_id: "profile-1", average_rating: 4.5, total_ratings: -1 },
      { profile_id: "profile-1", average_rating: 4.5, total_ratings: 1.5 },
      { profile_id: "profile-1", average_rating: 4.5, total_ratings: null },
      { profile_id: "profile-1", average_rating: true, total_ratings: 1 },
    ]) {
      rpcMock.mockResolvedValue({ data, error: null });
      await expect(RideRatingService.getSummary("profile-1")).rejects.toThrow(
        /Resumo de avaliacoes/,
      );
    }
  });

  it("resumo inconsistente (media sem contagem ou contagem sem media) lanca", async () => {
    for (const data of [
      { profile_id: "profile-1", average_rating: 4.5, total_ratings: 0 },
      { profile_id: "profile-1", average_rating: 0, total_ratings: 3 },
    ]) {
      rpcMock.mockResolvedValue({ data, error: null });
      await expect(RideRatingService.getSummary("profile-1")).rejects.toThrow(
        /Resumo de avaliacoes/,
      );
    }
  });

  it("perfil vazio nao chega na RPC; erro da RPC propaga", async () => {
    await expect(RideRatingService.getSummary("  ")).rejects.toThrow(/perfil/);
    expect(rpcMock).not.toHaveBeenCalled();

    rpcMock.mockResolvedValue({ data: null, error: new Error("rpc down") });
    await expect(RideRatingService.getSummary("profile-1")).rejects.toThrow(
      "rpc down",
    );
  });

  it("upsert: corrida vazia nao chega na RPC", async () => {
    await expect(
      RideRatingService.upsert({ rideId: " ", rating: 5 }),
    ).rejects.toThrow(/corrida/);
    expect(rpcMock).not.toHaveBeenCalled();
  });

  it("upsert: ids vazios na resposta nao sao sucesso provado", async () => {
    for (const data of [
      { ratingId: "", trustEventId: "event-1" },
      { ratingId: "rating-1", trustEventId: "  " },
      { ratingId: " rating-1 ", trustEventId: "event-1" },
    ]) {
      rpcMock.mockResolvedValue({ data, error: null });
      await expect(
        RideRatingService.upsert({ rideId: "ride-1", rating: 5 }),
      ).rejects.toThrow(/comando de avaliacao/);
    }
  });
});
