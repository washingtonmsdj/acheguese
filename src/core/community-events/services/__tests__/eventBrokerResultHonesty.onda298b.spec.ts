import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ invokeSupabaseBroker: vi.fn() }));

vi.mock("@/core/infrastructure/edge-functions/edgeFunctionBroker", () => ({
  invokeSupabaseBroker: mocks.invokeSupabaseBroker,
}));
vi.mock("@/integrations/supabase", () => ({ supabase: { from: vi.fn() } }));

import { EventMutationService } from "../EventMutationService";

const service = new EventMutationService();
const EVENT = "11111111-1111-4111-8111-111111111111";
const PROFILE = "22222222-2222-4222-8222-222222222222";
const WHEN = "2026-12-18T12:00:00.000Z";

describe("onda 298B — resultado do broker event-rpc nunca vira sucesso falso", () => {
  beforeEach(() => vi.resetAllMocks());

  it("join: {joined:false} do broker (RPC sem dado) rejeita", async () => {
    mocks.invokeSupabaseBroker.mockResolvedValueOnce({ joined: false });
    await expect(service.joinEvent(EVENT, PROFILE)).rejects.toThrow(
      /não confirmada/,
    );
  });

  it("join: joined e alreadyParticipating confirmados resolvem", async () => {
    mocks.invokeSupabaseBroker.mockResolvedValueOnce({
      joined: true,
      alreadyParticipating: false,
    });
    await expect(service.joinEvent(EVENT, PROFILE)).resolves.toBeUndefined();
    mocks.invokeSupabaseBroker.mockResolvedValueOnce({
      joined: false,
      alreadyParticipating: true,
    });
    await expect(service.joinEvent(EVENT, PROFILE)).resolves.toBeUndefined();
  });

  it("leave: {left:false} rejeita; left confirmado resolve", async () => {
    mocks.invokeSupabaseBroker.mockResolvedValueOnce({ left: false });
    await expect(service.leaveEvent(EVENT, PROFILE)).rejects.toThrow(
      /não confirmado/,
    );
    mocks.invokeSupabaseBroker.mockResolvedValueOnce({
      left: true,
      participantId: PROFILE,
      currentParticipants: 0,
    });
    await expect(service.leaveEvent(EVENT, PROFILE)).resolves.toBeUndefined();
  });

  it("checkIn: {error:internal_error} rejeita; data válida resolve", async () => {
    mocks.invokeSupabaseBroker.mockResolvedValueOnce({ error: "internal_error" });
    await expect(service.checkInEvent(EVENT, PROFILE)).rejects.toThrow(
      /não confirmado/,
    );
    mocks.invokeSupabaseBroker.mockResolvedValueOnce({
      participantId: PROFILE,
      profileId: PROFILE,
      checkedInAt: WHEN,
    });
    await expect(service.checkInEvent(EVENT, PROFILE)).resolves.toBe(WHEN);
  });

  it("checkInByCode: sem profileId/data rejeita; completo resolve", async () => {
    mocks.invokeSupabaseBroker.mockResolvedValueOnce({ error: "internal_error" });
    await expect(service.checkInEventByCode(EVENT, PROFILE)).rejects.toThrow(
      /não confirmado/,
    );
    mocks.invokeSupabaseBroker.mockResolvedValueOnce({
      participantId: PROFILE,
      profileId: PROFILE,
      checkedInAt: WHEN,
    });
    await expect(service.checkInEventByCode(EVENT, PROFILE)).resolves.toEqual({
      profileId: PROFILE,
      checkedInAt: WHEN,
    });
  });

  it("markReviewHelpful: fallback {marked:false,alreadyMarked:false} rejeita", async () => {
    mocks.invokeSupabaseBroker.mockResolvedValueOnce({
      marked: false,
      alreadyMarked: false,
    });
    await expect(service.markReviewHelpful(EVENT, PROFILE)).rejects.toThrow(
      /não registrada/,
    );
    mocks.invokeSupabaseBroker.mockResolvedValueOnce({
      marked: false,
      alreadyMarked: true,
    });
    await expect(
      service.markReviewHelpful(EVENT, PROFILE),
    ).resolves.toBeUndefined();
  });
});
