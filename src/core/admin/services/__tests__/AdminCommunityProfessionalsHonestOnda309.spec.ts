import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 309A — AdminServicos (moderação de profissionais):
// getAllProfessionals engolia erro de leitura e devolvia [], e a
// tela afirmava "Nenhum resultado" — fila limpa inventada. O loop
// também confiava cegamente no nextPage (não avançar = loop
// infinito) e aceitava duplicados entre páginas.

const listMock = vi.hoisted(() => vi.fn());

vi.mock("@/core/professional/services/ProfessionalService", () => ({
  ProfessionalService: { getProfessionalsList: listMock },
}));

import { adminCommunityService } from "@/core/admin/services/AdminCommunityService";

const pro = (id: string) => ({ id }) as never;

beforeEach(() => listMock.mockReset());

describe("AdminCommunityService.getAllProfessionals (309A)", () => {
  it("vazio só com leitura concluída vazia", async () => {
    listMock.mockResolvedValue({ professionals: [], nextPage: undefined });
    await expect(adminCommunityService.getAllProfessionals()).resolves.toEqual([]);
  });

  it("pagina até esgotar e devolve todos", async () => {
    listMock
      .mockResolvedValueOnce({ professionals: [pro("a"), pro("b")], nextPage: 1 })
      .mockResolvedValueOnce({ professionals: [pro("c")], nextPage: undefined });
    const result = await adminCommunityService.getAllProfessionals();
    expect(result.map((p) => p.id)).toEqual(["a", "b", "c"]);
    expect(listMock).toHaveBeenNthCalledWith(2, { pageParam: 1 });
  });

  it("erro na primeira pagina propaga sem virar vazio", async () => {
    listMock.mockRejectedValueOnce(new Error("boom-309"));
    await expect(adminCommunityService.getAllProfessionals()).rejects.toThrow(
      "boom-309",
    );
  });

  it("erro em página seguinte propaga, sem lista parcial", async () => {
    listMock
      .mockResolvedValueOnce({ professionals: [pro("a")], nextPage: 1 })
      .mockImplementationOnce(async () => { throw new Error("timeout"); });
    await expect(adminCommunityService.getAllProfessionals()).rejects.toThrow(
      "timeout",
    );
  });

  it("nextPage que não avança lança em vez de loop infinito", async () => {
    listMock.mockResolvedValue({ professionals: [pro("a")], nextPage: 0 });
    await expect(adminCommunityService.getAllProfessionals()).rejects.toThrow(
      /nextPage não avança/,
    );
    expect(listMock).toHaveBeenCalledTimes(1);
  });

  it("nextPage não inteiro lança", async () => {
    listMock.mockResolvedValue({ professionals: [], nextPage: 1.5 });
    await expect(adminCommunityService.getAllProfessionals()).rejects.toThrow(
      /nextPage não avança/,
    );
  });

  it("duplicado entre páginas lança", async () => {
    listMock
      .mockResolvedValueOnce({ professionals: [pro("a")], nextPage: 1 })
      .mockResolvedValueOnce({ professionals: [pro("a")], nextPage: undefined });
    await expect(adminCommunityService.getAllProfessionals()).rejects.toThrow(
      /duplicado/,
    );
  });

  it("página malformada ou profissional sem id lança", async () => {
    listMock.mockResolvedValueOnce({ professionals: null, nextPage: undefined });
    await expect(adminCommunityService.getAllProfessionals()).rejects.toThrow(
      /malformada/,
    );
    listMock.mockResolvedValueOnce({
      professionals: [pro("  ")],
      nextPage: undefined,
    });
    await expect(adminCommunityService.getAllProfessionals()).rejects.toThrow(
      /sem id/,
    );
  });
});
