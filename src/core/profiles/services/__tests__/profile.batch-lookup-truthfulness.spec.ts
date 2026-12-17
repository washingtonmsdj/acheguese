import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  select: vi.fn(),
  in: vi.fn(),
  order: vi.fn(),
  range: vi.fn(),
  trackError: vi.fn(),
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: mocks.from },
}));

vi.mock("@/shared/utils/errorTracking", () => ({
  trackError: mocks.trackError,
}));

import { EXHAUSTIVE_READ_PAGE_SIZE } from "@/shared/utils/exhaustiveRead";
import {
  getProfilesByIds,
  getProfilesSummary,
  getProfilesSummaryExtended,
} from "../profile.queries";

const readers = [
  { name: "getProfilesByIds", read: getProfilesByIds },
  { name: "getProfilesSummary", read: getProfilesSummary },
  { name: "getProfilesSummaryExtended", read: getProfilesSummaryExtended },
] as const;

describe("Profile: consultas em lote devolvem vazio apenas quando confirmado", () => {
  beforeEach(() => {
    vi.resetAllMocks();

    // As leituras em lote paginam via fetchAllRowsInChunks (SSOT
    // exhaustiveRead): a consulta e remontada por pagina como
    // from().select().in().order().range(from, to), e so o range()
    // resolve a promessa. Mockar o in() como terminal esconde essa
    // cadeia e quebra a spec sem tocar o comportamento real.
    const chain = {
      select: mocks.select,
      in: mocks.in,
      order: mocks.order,
      range: mocks.range,
    };

    mocks.from.mockReturnValue(chain);
    mocks.select.mockReturnValue(chain);
    mocks.in.mockReturnValue(chain);
    mocks.order.mockReturnValue(chain);
  });

  for (const reader of readers) {
    it(`${reader.name}: lote sem IDs nao consulta banco`, async () => {
      await expect(reader.read([])).resolves.toEqual([]);
      expect(mocks.from).not.toHaveBeenCalled();
    });

    it(`${reader.name}: vazio confirmado mantem []`, async () => {
      mocks.range.mockResolvedValueOnce({ data: [], error: null });

      await expect(reader.read(["profile-1"])).resolves.toEqual([]);
      expect(mocks.from).toHaveBeenCalledWith("public_profiles");
      expect(mocks.in).toHaveBeenCalledWith("id", ["profile-1"]);
      expect(mocks.order).toHaveBeenCalledWith("id", { ascending: true });
      expect(mocks.range).toHaveBeenCalledWith(0, EXHAUSTIVE_READ_PAGE_SIZE - 1);
      expect(mocks.trackError).not.toHaveBeenCalled();
    });

    it(`${reader.name}: nao repete IDs no filtro do owner`, async () => {
      mocks.range.mockResolvedValueOnce({ data: [], error: null });

      await reader.read(["profile-1", "profile-1", "profile-2"]);

      expect(mocks.in).toHaveBeenCalledWith("id", ["profile-1", "profile-2"]);
    });

    it(`${reader.name}: erro PostgREST propaga sem simular ausencia`, async () => {
      const error = { code: "PGRST301", message: "PostgREST authorization failure" };
      mocks.range.mockResolvedValueOnce({ data: null, error });

      await expect(reader.read(["profile-1"])).rejects.toBe(error);
      expect(mocks.trackError).toHaveBeenCalledWith(
        error,
        expect.objectContaining({
          component: "profile.queries",
          action: reader.name,
          metadata: { ids: ["profile-1"] },
        }),
      );
    });

    it(`${reader.name}: erro de transporte nao se transforma em lista vazia`, async () => {
      const error = new Error("profile database unavailable");
      mocks.range.mockRejectedValueOnce(error);

      await expect(reader.read(["profile-1"])).rejects.toBe(error);
    });
  }

  it("getProfilesByIds preserva a colecao real do PostgREST", async () => {
    const profiles = [{ id: "profile-1", name: "Perfil Um" }];
    mocks.range.mockResolvedValueOnce({ data: profiles, error: null });

    // A leitura exaustiva agrega as paginas numa lista nova: o contrato
    // e o conteudo, nao a identidade do array da pagina.
    await expect(getProfilesByIds(["profile-1"])).resolves.toEqual(profiles);
  });

  it("getProfilesByIds pagina alem do teto de linhas sem truncar em silencio", async () => {
    const firstPage = Array.from({ length: EXHAUSTIVE_READ_PAGE_SIZE }, (_, index) => ({
      id: `profile-${index}`,
      name: `Perfil ${index}`,
    }));
    const lastProfile = { id: "profile-extra", name: "Perfil Extra" };
    mocks.range
      .mockResolvedValueOnce({ data: firstPage, error: null })
      .mockResolvedValueOnce({ data: [lastProfile], error: null });

    const profiles = await getProfilesByIds(["profile-1"]);

    expect(profiles).toHaveLength(EXHAUSTIVE_READ_PAGE_SIZE + 1);
    expect(profiles[profiles.length - 1]).toEqual(lastProfile);
    expect(mocks.range).toHaveBeenNthCalledWith(1, 0, EXHAUSTIVE_READ_PAGE_SIZE - 1);
    expect(mocks.range).toHaveBeenNthCalledWith(
      2,
      EXHAUSTIVE_READ_PAGE_SIZE,
      EXHAUSTIVE_READ_PAGE_SIZE * 2 - 1,
    );
  });

  it("getProfilesByIds nao devolve lista parcial quando uma pagina seguinte falha", async () => {
    const firstPage = Array.from({ length: EXHAUSTIVE_READ_PAGE_SIZE }, (_, index) => ({
      id: `profile-${index}`,
      name: `Perfil ${index}`,
    }));
    const error = { code: "PGRST301", message: "PostgREST authorization failure" };
    mocks.range
      .mockResolvedValueOnce({ data: firstPage, error: null })
      .mockResolvedValueOnce({ data: null, error });

    await expect(getProfilesByIds(["profile-1"])).rejects.toBe(error);
    expect(mocks.trackError).toHaveBeenCalledWith(
      error,
      expect.objectContaining({
        component: "profile.queries",
        action: "getProfilesByIds",
        metadata: { ids: ["profile-1"] },
      }),
    );
  });

  it("getProfilesSummary usa apenas o mapper canonico de resumo", async () => {
    mocks.range.mockResolvedValueOnce({
      data: [{ id: "profile-1", display_name: null, name: "Perfil Um", avatar_url: null, verified: true }],
      error: null,
    });

    await expect(getProfilesSummary(["profile-1"])).resolves.toEqual([
      { id: "profile-1", displayName: "Perfil Um", avatarUrl: null, verified: true },
    ]);
  });

  it("getProfilesSummaryExtended mantem visibilidade publica sem dados privados", async () => {
    mocks.range.mockResolvedValueOnce({
      data: [{
        id: "profile-1",
        display_name: "Perfil Um",
        username: "perfil-um",
        avatar_url: null,
        public_neighborhood: "Barra",
      }],
      error: null,
    });

    await expect(getProfilesSummaryExtended(["profile-1"])).resolves.toEqual([
      {
        id: "profile-1",
        displayName: "Perfil Um",
        username: "perfil-um",
        avatarUrl: null,
        verified: false,
        neighborhood: "Barra",
        whatsapp: null,
      },
    ]);
  });
});
