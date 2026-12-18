import { describe, expect, it } from "vitest";
import type { Business as CoreBusiness } from "@/core/business/types/Business";
import {
  buildHeroBusinessMarker,
  normalizeRealBusinessEntry,
} from "./presentation";

/**
 * Pipeline do mapa do hero da landing (onda 344A):
 * useBusinessList -> normalizeRealBusinessEntry -> marcador.
 * O mapper normaliza a média, mas deixa `total_reviews || 0` cru;
 * e `isOpen` é horário, não status da entidade publicada.
 */
function heroEntry(params: {
  rating: number;
  totalReviews: number;
  horario?: CoreBusiness["horario_funcionamento"];
}) {
  return normalizeRealBusinessEntry({
    id: "biz-1",
    name: "Loja",
    category: "Outros",
    rating: params.rating,
    total_reviews: params.totalReviews,
    horario_funcionamento: params.horario,
    address: { latitude: -12.97, longitude: -38.5 },
  } as CoreBusiness);
}

describe("marcador do hero da landing (onda 344A)", () => {
  it("par provado leva nota ao marcador, mesmo sem horário conhecido", () => {
    const marker = buildHeroBusinessMarker(
      heroEntry({ rating: 4.8, totalReviews: 12 }),
    );
    expect(marker.metadata?.rating).toBe(4.8);
    // Sem horário o pin não vira entidade inativa: horário
    // desconhecido/fechado não é status da empresa publicada.
    expect(marker.status).toBe("active");
    expect(marker.coordinates).toEqual({
      latitude: -12.97,
      longitude: -38.5,
    });
    expect(marker.title).toBe("Loja");
  });

  it("nota stale com 0 avaliações não vira reputação no mapa do hero", () => {
    const marker = buildHeroBusinessMarker(
      heroEntry({ rating: 4.8, totalReviews: 0 }),
    );
    expect(marker.metadata).not.toHaveProperty("rating");
    expect(marker.status).toBe("active");
  });

  it("contagem sem média válida ou contagem inválida não inventa nota", () => {
    for (const entry of [
      heroEntry({ rating: 0, totalReviews: 3 }),
      heroEntry({ rating: 99, totalReviews: 3 }),
      heroEntry({ rating: 4.8, totalReviews: -3 }),
      heroEntry({ rating: 4.8, totalReviews: 2.5 }),
    ]) {
      expect(buildHeroBusinessMarker(entry).metadata).not.toHaveProperty(
        "rating",
      );
    }
  });

  it("empresa fechada agora continua entidade ativa no pin", () => {
    const closedAllWeek = Object.fromEntries(
      [
        "domingo",
        "segunda",
        "terca",
        "quarta",
        "quinta",
        "sexta",
        "sabado",
      ].map((day) => [day, { closed: true }]),
    ) as CoreBusiness["horario_funcionamento"];
    const entry = heroEntry({
      rating: 4.8,
      totalReviews: 12,
      horario: closedAllWeek,
    });
    expect(entry.isOpen).toBe(false);
    expect(buildHeroBusinessMarker(entry).status).toBe("active");
  });
});
