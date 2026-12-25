import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 317B — autocomplete de menções do Q&A: erro ≠ "sem sugestões".
// Item registrado na fila pela 307B: searchMentions devolvia [] em
// qualquer falha (rede/RLS dos serviços de profissionais/empresas) e o
// AnswerForm não mostrava nada — indistinguível de "nenhuma indicação
// com esse nome". A leitura agora propaga o erro; [] só em busca
// bem-sucedida sem resultado (ou termo curto demais para buscar).

const searchProfessionals = vi.fn();
const searchBusinessesByName = vi.fn();

vi.mock("@/integrations/supabase", () => ({ supabase: { from: vi.fn() } }));
vi.mock("@/shared/utils/errorTracking", () => ({ trackError: vi.fn() }));
vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: { getProfilesSummary: vi.fn(async () => []) },
}));
vi.mock("@/core/professional/services/ProfessionalService", () => ({
  ProfessionalService: {
    getProfessionalsByIds: vi.fn(async () => []),
    searchProfessionals: (...args: unknown[]) => searchProfessionals(...args),
  },
}));
vi.mock("@/core/business/services/BusinessService", () => ({
  BusinessService: {
    getBusinessesByIds: vi.fn(async () => []),
    searchBusinessesByName: (...args: unknown[]) =>
      searchBusinessesByName(...args),
  },
}));

import { CommunityQAService } from "./CommunityQAService";

describe("CommunityQAService.searchMentions — erro propaga (onda 317B)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("falha de um dos lados é parcial sinalizado, nunca lista vazia silenciosa", async () => {
    searchProfessionals.mockRejectedValue(new Error("network down"));
    searchBusinessesByName.mockResolvedValue([
      { id: "b1", name: "Pizzaria", category: "food" },
    ]);

    // Contrato integrado (onda 21 + 317B): parcial preserva a fonte ok
    // com partialError; rejeição só quando as duas fontes falham.
    await expect(CommunityQAService.searchMentions("pizza")).resolves.toEqual({
      partialError: true,
      results: [
        {
          id: "b1",
          name: "Pizzaria",
          type: "business",
          category: "food",
          slug: undefined,
          neighborhood: undefined,
        },
      ],
    });
    searchBusinessesByName.mockRejectedValue(new Error("network down"));
    await expect(CommunityQAService.searchMentions("pizza")).rejects.toThrow(
      "network down",
    );
  });

  it("busca bem-sucedida sem resultado devolve [] (vazio de verdade)", async () => {
    searchProfessionals.mockResolvedValue([]);
    searchBusinessesByName.mockResolvedValue([]);

    await expect(CommunityQAService.searchMentions("xyz")).resolves.toEqual({
      results: [],
      partialError: false,
    });
  });

  it("busca bem-sucedida mapeia profissionais e empresas", async () => {
    searchProfessionals.mockResolvedValue([
      { id: "p1", name: "Ana", category: "beleza", service: "Manicure" },
    ]);
    searchBusinessesByName.mockResolvedValue([
      { id: "b1", name: "Pizzaria", category: "food", slug: "pizzaria" },
    ]);

    await expect(CommunityQAService.searchMentions("ana")).resolves.toEqual({
      partialError: false,
      results: [
      {
        id: "p1",
        name: "Ana",
        type: "professional",
        category: "beleza",
        service: "Manicure",
        rating: undefined,
      },
      {
        id: "b1",
        name: "Pizzaria",
        type: "business",
        category: "food",
        slug: "pizzaria",
        neighborhood: undefined,
      },
      ],
    });
  });

  it("termo com menos de 2 caracteres não busca e devolve []", async () => {
    await expect(CommunityQAService.searchMentions("a")).resolves.toEqual({
      results: [],
      partialError: false,
    });
    expect(searchProfessionals).not.toHaveBeenCalled();
    expect(searchBusinessesByName).not.toHaveBeenCalled();
  });
});
