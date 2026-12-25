import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Onda 290B — leitura de participação/check-in/participantes:
 * erro != não-inscrito / sem check-in / lista vazia.
 * Antes: isParticipating devolvia false, getCheckInStatus null e
 * getEventParticipants [] em qualquer falha — inscrito via "garanta
 * sua vaga", QR/check-in negados como "inscrição necessária",
 * check-in confirmado reabria e organizador lia "nenhum participante".
 */

const state = vi.hoisted(() => ({
  result: { data: null as unknown, error: null as unknown },
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: () => {
      const builder: Record<string, unknown> = {};
      builder.select = () => builder;
      builder.eq = () => builder;
      builder.maybeSingle = async () => state.result;
      builder.then = (
        resolve: (value: typeof state.result) => void,
      ) => resolve(state.result);
      return builder;
    },
  },
}));

vi.mock("@/core/infrastructure/edge-functions/edgeFunctionBroker", () => ({
  invokeSupabaseBroker: vi.fn(),
}));

vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

import { EventMutationService } from "../EventMutationService";

const service = new EventMutationService();
const dbError = { message: "connection reset", code: "08006" };

beforeEach(() => {
  state.result = { data: null, error: null };
});

describe("isParticipating — erro != não inscrito", () => {
  it("propaga falha de leitura em vez de false", async () => {
    state.result = { data: null, error: dbError };
    await expect(service.isParticipating("e1", "p1")).rejects.toThrow(
      /verificar participacao/i,
    );
  });

  it("false só quando a consulta responde sem participação", async () => {
    state.result = { data: null, error: null };
    await expect(service.isParticipating("e1", "p1")).resolves.toBe(false);
  });

  it("true quando há participação", async () => {
    state.result = { data: { id: "part-1" }, error: null };
    await expect(service.isParticipating("e1", "p1")).resolves.toBe(true);
  });
});

describe("getCheckInStatus — erro != sem check-in", () => {
  it("propaga falha de leitura em vez de null", async () => {
    state.result = { data: null, error: dbError };
    await expect(service.getCheckInStatus("e1", "p1")).rejects.toThrow(
      /verificar check-in/i,
    );
  });

  it("null só quando a consulta responde sem checked_in_at", async () => {
    state.result = { data: { checked_in_at: null }, error: null };
    await expect(service.getCheckInStatus("e1", "p1")).resolves.toBeNull();
  });

  it("devolve o instante quando o check-in existe", async () => {
    state.result = {
      data: { checked_in_at: "2026-12-18T12:00:00.000Z" },
      error: null,
    };
    await expect(service.getCheckInStatus("e1", "p1")).resolves.toBe(
      "2026-12-18T12:00:00.000Z",
    );
  });
});

describe("getEventParticipants — erro != lista vazia", () => {
  it("propaga falha de leitura em vez de []", async () => {
    state.result = { data: null, error: dbError };
    await expect(service.getEventParticipants("e1")).rejects.toThrow(
      /listar participantes/i,
    );
  });

  it("[] só quando a consulta responde vazia", async () => {
    state.result = { data: [], error: null };
    await expect(service.getEventParticipants("e1")).resolves.toEqual([]);
  });
});
