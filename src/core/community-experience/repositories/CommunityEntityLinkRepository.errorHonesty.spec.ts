import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 287B — vinculos comunidade<->entidade: erro != "sem vinculos".
// Antes, a falha virava [] e o overview caia no fallback territorial
// como se a comunidade nao tivesse entidades vinculadas.

const db = vi.hoisted(() => ({
  payload: { data: [] as unknown[] | null, error: null as { message: string } | null },
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: () => {
      const query: Record<string, unknown> = {};
      for (const method of ["select", "eq", "or", "order", "in", "limit"]) {
        query[method] = () => query;
      }
      query.then = (resolve: (value: typeof db.payload) => void) =>
        resolve(db.payload);
      return query;
    },
  },
}));

import { CommunityEntityLinkRepository } from "./CommunityEntityLinkRepository";

describe("CommunityEntityLinkRepository — erro nao vira lista vazia", () => {
  beforeEach(() => {
    db.payload = { data: [], error: null };
  });

  it("listActiveByCommunity rejeita em erro de leitura", async () => {
    db.payload = { data: null, error: { message: "links boom" } };
    await expect(
      CommunityEntityLinkRepository.listActiveByCommunity("community-1"),
    ).rejects.toMatchObject({ message: "links boom" });
  });

  it("listActiveByEntity rejeita em erro de leitura", async () => {
    db.payload = { data: null, error: { message: "links boom" } };
    await expect(
      CommunityEntityLinkRepository.listActiveByEntity(
        "business",
        "business-1",
      ),
    ).rejects.toMatchObject({ message: "links boom" });
  });

  it("vazio legitimo continua []", async () => {
    await expect(
      CommunityEntityLinkRepository.listActiveByCommunity("community-1"),
    ).resolves.toEqual([]);
  });
});
