import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 289B — resolução de URL de classificado: erro != 404.
// resolveByPublicId/getUrlContext engoliam qualquer falha (rede,
// banco, dado incompleto) devolvendo null, e as rotas curta/canônica
// traduziam null E exceção para "404 — não existe mais". Agora null
// é só "não encontrado"; falha propaga e a rota mostra estado de
// erro próprio com retry. Segmento malformado segue 404 legítimo.

const queries = vi.hoisted(() => ({
  getAllClassifieds: vi.fn(),
}));

vi.mock("@/core/classifieds/services/classifieds.queries", () => ({
  getAllClassifieds: queries.getAllClassifieds,
}));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

import { classifiedUrlService } from "../ClassifiedUrlService";

const row = {
  id: "11111111-1111-1111-1111-111111111111",
  public_id: "ab12cd34",
  slug: "armario-de-cozinha",
  category_slug: "moveis",
  subcategory_slug: "cozinha",
  territory: { geographic_path: "/br/ba/salvador/pituba" },
};

beforeEach(() => {
  queries.getAllClassifieds.mockReset();
});

describe("ClassifiedUrlService resolução (onda 289B)", () => {
  it("resolve anúncio existente", async () => {
    queries.getAllClassifieds.mockResolvedValue([row]);
    await expect(
      classifiedUrlService.resolveByPublicId("ab12cd34"),
    ).resolves.toMatchObject({ id: row.id, public_id: "ab12cd34" });
  });

  it("null somente quando não encontrado", async () => {
    queries.getAllClassifieds.mockResolvedValue([]);
    await expect(
      classifiedUrlService.resolveByPublicId("ab12cd34"),
    ).resolves.toBeNull();
  });

  it("falha de leitura propaga, não vira 404", async () => {
    const failure = new Error("network down");
    queries.getAllClassifieds.mockRejectedValue(failure);
    await expect(
      classifiedUrlService.resolveByPublicId("ab12cd34"),
    ).rejects.toBe(failure);
    await expect(
      classifiedUrlService.resolveByCanonicalUrl(
        "ba",
        "salvador",
        "pituba",
        "moveis",
        "cozinha",
        "armario-de-cozinha",
        "ab12cd34",
      ),
    ).rejects.toBe(failure);
  });

  it("dado incompleto do anúncio é erro, não 404", async () => {
    queries.getAllClassifieds.mockResolvedValue([
      { ...row, category_slug: null },
    ]);
    await expect(
      classifiedUrlService.resolveByPublicId("ab12cd34"),
    ).rejects.toThrow(/Dados incompletos/);
  });

  it("segmento malformado na URL canônica é 404 sem consultar leitura", async () => {
    await expect(
      classifiedUrlService.resolveByCanonicalUrl(
        "BA!",
        "salvador",
        "pituba",
        "moveis",
        "cozinha",
        "armario-de-cozinha",
        "ab12cd34",
      ),
    ).resolves.toBeNull();
    expect(queries.getAllClassifieds).not.toHaveBeenCalled();
  });

  it("URL canônica divergente segue 404", async () => {
    queries.getAllClassifieds.mockResolvedValue([row]);
    await expect(
      classifiedUrlService.resolveByCanonicalUrl(
        "ba",
        "salvador",
        "pituba",
        "moveis",
        "cozinha",
        "outro-slug",
        "ab12cd34",
      ),
    ).resolves.toBeNull();
  });

  it("rotas curta/canônica têm estado de erro com retry, distinto do 404", () => {
    for (const file of [
      "src/app/routes/classifieds/ClassifiedShortRoute.tsx",
      "src/app/routes/classifieds/ClassifiedCanonicalRoute.tsx",
    ]) {
      const source = readFileSync(file, "utf8");
      expect(source).toContain("status: 'error'");
      expect(source).toContain("Não foi possível carregar este classificado");
      expect(source).toContain("Tentar novamente");
      expect(source).not.toContain(
        "logger.error('[ClassifiedShortRoute] Erro ao resolver:', error);\n        setResolution({ status: 'not-found' })",
      );
    }
  });
});
