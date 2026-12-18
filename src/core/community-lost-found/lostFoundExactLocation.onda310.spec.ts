import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { NovoAchadoPerdidoSchema } from "@/shared/validation/schemas/lostfound.schema";

/**
 * Onda 310B — Achados & Perdidos: localização exata coletada e descartada.
 *
 * `lost_found_posts` não tem colunas latitude/longitude (types.generated),
 * o serviço não as envia nem lê, e o detalhe fixava latitude/longitude
 * em null. Mesmo assim o formulário pedia "Localização Exata" no mapa e
 * afirmava "Localização marcada" — dado descartado em silêncio com tela
 * de sucesso. A UI não coleta o que não persiste (precedente 297B).
 */
describe("Achados & Perdidos — sem localização exata fantasma", () => {
  it("schema do formulário não carrega latitude/longitude", () => {
    const parsed = NovoAchadoPerdidoSchema.parse({
      tipo: "perdido",
      category: "chaves",
      titulo: "Chave perdida",
      dateOcorrido: new Date(),
      latitude: -12.97,
      longitude: -38.5,
    });
    expect(parsed).not.toHaveProperty("latitude");
    expect(parsed).not.toHaveProperty("longitude");
  });

  it("formulário não pede ponto exato que o payload não persiste", () => {
    const source = readFileSync(
      "src/core/community-lost-found/pages/NovoAchadoPerdidoPage.tsx",
      "utf8",
    );
    expect(source).not.toContain("Localização Exata");
    expect(source).not.toContain("LocationPickerSheet");
  });

  it("detalhe não promete minimapa de coordenada que nunca chega", () => {
    const source = readFileSync(
      "src/core/community-lost-found/pages/AchadoPerdidoDetailPage.tsx",
      "utf8",
    );
    expect(source).not.toContain("LostFoundMiniMap");
    expect(source).not.toContain("latitude: null");
  });
});
