import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 283B: erro de leitura de participacao/check-in/avaliacoes nao pode
// virar falso/vazio/null (reinscricao oferecida, check-in escondido,
// "nenhuma avaliacao", "nenhum participante").
const state = vi.hoisted(() => ({
  result: { data: null as unknown, error: null as { message: string } | null },
}));

vi.mock("@/integrations/supabase", () => {
  const builder: Record<string, unknown> = {};
  builder.select = () => builder;
  builder.eq = () => builder;
  builder.order = () => builder;
  builder.maybeSingle = async () => state.result;
  builder.then = (resolve: (value: unknown) => unknown) =>
    Promise.resolve(state.result).then(resolve);
  return { supabase: { from: () => builder } };
});

import { EventEngagementService } from "../EventEngagementService";
import { eventMutationService } from "../EventMutationService";

describe("eventos: erro != falso/vazio (onda 283B)", () => {
  beforeEach(() => {
    state.result = { data: null, error: { message: "boom" } };
  });

  it("isParticipating lanca em erro, nao devolve false", async () => {
    await expect(eventMutationService.isParticipating("e1", "p1")).rejects.toThrow(
      /participacao/i,
    );
  });

  it("getEventParticipants lanca em erro, nao devolve []", async () => {
    await expect(eventMutationService.getEventParticipants("e1")).rejects.toThrow(
      /participantes/i,
    );
  });

  it("getCheckInStatus lanca em erro, nao devolve null", async () => {
    await expect(eventMutationService.getCheckInStatus("e1", "p1")).rejects.toThrow(
      /check-in/i,
    );
  });

  it("getReviews lanca em erro, nao devolve []", async () => {
    await expect(EventEngagementService.getReviews("e1")).rejects.toThrow(/avaliacoes/i);
  });

  it("sem erro, vazio de verdade continua vazio", async () => {
    state.result = { data: null, error: null };
    await expect(eventMutationService.isParticipating("e1", "p1")).resolves.toBe(false);
    await expect(eventMutationService.getCheckInStatus("e1", "p1")).resolves.toBeNull();

    state.result = { data: [], error: null };
    await expect(eventMutationService.getEventParticipants("e1")).resolves.toEqual([]);
    await expect(EventEngagementService.getReviews("e1")).resolves.toEqual([]);
  });
});
