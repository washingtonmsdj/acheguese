import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { toClassifiedInsert } from "../classifieds.write-model";
import type { CreateClassifiedInput } from "../types";

/**
 * Onda 286B — rascunho na criacao.
 *
 * A etapa Visibilidade do NovoClassificadoPage promete "Desative
 * para salvar como rascunho", mas handlePublish nao enviava o
 * isActive e toClassifiedInsert forcava status ACTIVE: o vendedor
 * desativava, via "Anúncio publicado com sucesso!" e o anuncio
 * nascia publico. Sucesso falso + escolha descartada em silencio.
 */
const base: CreateClassifiedInput = {
  title: "Bike aro 29",
  description: "Usada, revisada",
  price: 900,
  category: "esporte",
  condition: "usado",
  photos: [],
  location_id: "loc-1",
};

describe("criacao de classificado — visibilidade/rascunho (onda 286B)", () => {
  it("sem status declarado nasce active (chamadores legados)", () => {
    expect(toClassifiedInsert("u1", base, "bike").status).toBe("active");
  });

  it("status inactive grava rascunho, nao publico", () => {
    expect(
      toClassifiedInsert("u1", { ...base, status: "inactive" }, "bike")
        .status,
    ).toBe("inactive");
    expect(
      toClassifiedInsert("u1", { ...base, status: "active" }, "bike").status,
    ).toBe("active");
  });

  it("recusa status de transicao posterior ou lixo na criacao", () => {
    for (const status of ["sold", "pending", "rejected", "", "ACTIVE"]) {
      expect(() =>
        toClassifiedInsert(
          "u1",
          { ...base, status: status as CreateClassifiedInput["status"] },
          "bike",
        ),
      ).toThrow("O status do classificado e invalido.");
    }
  });

  it("NovoClassificadoPage envia a visibilidade e nao promete publicacao no rascunho", () => {
    const page = readFileSync(
      "src/modules/classifieds/pages/NovoClassificadoPage.tsx",
      "utf8",
    );
    expect(page).toContain('status: isActive ? "active" : "inactive"');
    expect(page).toContain("Anúncio salvo como rascunho.");
  });
});
