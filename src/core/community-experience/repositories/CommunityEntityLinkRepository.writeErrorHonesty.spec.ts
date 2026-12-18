import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 290B — escrita do vinculo comunidade<->entidade: erro != inelegivel.
// A 287B corrigiu as leituras (erro != "sem vinculos"); o caminho de escrita
// continuava devolvendo null em qualquer falha do insert, indistinguivel do
// null legitimo de "inelegivel/dado sujo" do CommunityEntityLinkService.
// Quem chama nao tinha como saber se o pedido foi recusado ou se o banco
// falhou — e o duplicado caia num findExistingLink que tambem engolia erro.

type Result = {
  data: unknown;
  error: { message: string; code?: string } | null;
};

const db = vi.hoisted(() => ({
  queue: [] as Result[],
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: () => {
      const query: Record<string, unknown> = {};
      for (const method of ["select", "eq", "or", "order", "in", "limit", "insert"]) {
        query[method] = () => query;
      }
      query.maybeSingle = () =>
        Promise.resolve(db.queue.shift() ?? { data: null, error: null });
      query.then = (resolve: (value: Result) => void) =>
        resolve(db.queue.shift() ?? { data: [], error: null });
      return query;
    },
  },
}));

import { CommunityEntityLinkRepository } from "./CommunityEntityLinkRepository";

const input = {
  communityId: "community-1",
  entityType: "business" as const,
  entityId: "business-1",
  createdByProfileId: "profile-1",
};

const record = { id: "link-1", community_id: "community-1" };

describe("CommunityEntityLinkRepository.requestCommunityLink — erro de escrita nao vira null", () => {
  beforeEach(() => {
    db.queue = [];
  });

  it("erro do insert rejeita, nunca resolve null (inelegivel falso)", async () => {
    db.queue = [{ data: null, error: { message: "insert boom", code: "XX000" } }];
    await expect(
      CommunityEntityLinkRepository.requestCommunityLink(input),
    ).rejects.toMatchObject({ message: "insert boom" });
  });

  it("insert sem linha devolvida rejeita (sem ack, sem sucesso presumido)", async () => {
    db.queue = [{ data: null, error: null }];
    await expect(
      CommunityEntityLinkRepository.requestCommunityLink(input),
    ).rejects.toThrow(/sem registro/i);
  });

  it("duplicado devolve o vinculo existente (idempotencia preservada)", async () => {
    db.queue = [
      { data: null, error: { message: "duplicate key value", code: "23505" } },
      { data: record, error: null },
    ];
    await expect(
      CommunityEntityLinkRepository.requestCommunityLink(input),
    ).resolves.toEqual(record);
  });

  it("duplicado com falha ao reler o existente rejeita, nao finge ausencia", async () => {
    db.queue = [
      { data: null, error: { message: "duplicate key value", code: "23505" } },
      { data: null, error: { message: "reread boom" } },
    ];
    await expect(
      CommunityEntityLinkRepository.requestCommunityLink(input),
    ).rejects.toMatchObject({ message: "reread boom" });
  });

  it("duplicado sem linha existente rejeita (estado inconsistente nao vira null)", async () => {
    db.queue = [
      { data: null, error: { message: "duplicate key value", code: "23505" } },
      { data: null, error: null },
    ];
    await expect(
      CommunityEntityLinkRepository.requestCommunityLink(input),
    ).rejects.toThrow(/duplicado/i);
  });

  it("sucesso devolve o registro criado", async () => {
    db.queue = [{ data: record, error: null }];
    await expect(
      CommunityEntityLinkRepository.requestCommunityLink(input),
    ).resolves.toEqual(record);
  });
});
