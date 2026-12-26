import { describe, expect, it } from "vitest";

import { areaPath, AREAS } from "@/app/pages/nordeste/areas";
import {
  ACTIVE_CONTENT,
  CONTENT_PACKS,
  getContentPack,
  HOOD_LABELS,
} from "@/app/pages/nordeste/territoryContent";
import {
  ACTIVE_TERRITORY,
  ACTIVE_TERRITORY_ID,
  ancestorsOf,
  childrenOf,
  getTerritory,
  TERRITORIES,
  territoryPath,
} from "@/app/pages/nordeste/territoryRegistry";

describe("registro de territórios", () => {
  it("ids são únicos e todo pai existe", () => {
    const ids = new Set(TERRITORIES.map((t) => t.id));
    expect(ids.size).toBe(TERRITORIES.length);
    for (const t of TERRITORIES) {
      if (t.parentId) expect(ids.has(t.parentId)).toBe(true);
    }
  });

  it("a hierarquia vai de Brasil até os bairros do Complexo", () => {
    expect(ancestorsOf(ACTIVE_TERRITORY_ID).map((t) => t.kind)).toEqual([
      "cidade",
      "estado",
      "pais",
    ]);
    const hoods = childrenOf(ACTIVE_TERRITORY_ID);
    expect(hoods.length).toBe(Object.keys(HOOD_LABELS).filter((h) => h !== "complexo").length);
    expect(hoods.every((h) => h.kind === "bairro" && h.status === "ativo")).toBe(true);
  });

  it("só o Complexo e seus bairros estão ativos; os níveis acima são planejados", () => {
    expect(ACTIVE_TERRITORY.status).toBe("ativo");
    for (const t of ancestorsOf(ACTIVE_TERRITORY_ID)) expect(t.status).toBe("planejado");
  });

  it("gera URLs no padrão territorial público", () => {
    expect(territoryPath("br")).toBe("/br");
    expect(territoryPath("ba")).toBe("/ba");
    expect(territoryPath("salvador")).toBe("/ba/salvador");
    expect(territoryPath(ACTIVE_TERRITORY_ID)).toBe(`/ba/salvador/${ACTIVE_TERRITORY_ID}`);
    expect(territoryPath("santa-cruz")).toBe("/ba/salvador/santa-cruz");
    expect(getTerritory("nao-existe")).toBeNull();
  });
});

describe("conteúdo por território", () => {
  it("o território ativo tem pacote, com dados consistentes", () => {
    expect(getContentPack(ACTIVE_TERRITORY_ID)).toBe(ACTIVE_CONTENT);
    expect(ACTIVE_CONTENT.businesses.length).toBeGreaterThan(0);
    expect(ACTIVE_CONTENT.places.length).toBeGreaterThan(0);
  });

  it("não publica número de apartamento, que pode ser a casa do titular", () => {
    const withApartment = ACTIVE_CONTENT.businesses.filter((business) =>
      /(?:^|[\s,])(?:ap|apto|apartamento)\.?\s/iu.test(business.address),
    );
    expect(withApartment.map((business) => business.id)).toEqual([]);
  });

  it("não publica cadastro cujo nome é o nome civil completo do titular", () => {
    // Só os ids: repetir os nomes aqui publicaria o que a regra protege.
    const withheld = [8, 273, 274, 276, 281, 287, 288];
    const published = new Set(ACTIVE_CONTENT.businesses.map((business) => business.id));
    expect(withheld.filter((id) => published.has(id))).toEqual([]);
  });

  it("todo pacote aponta para um território ativo existente", () => {
    for (const [id, pack] of Object.entries(CONTENT_PACKS)) {
      expect(pack.territoryId).toBe(id);
      expect(getTerritory(id)?.status).toBe("ativo");
    }
  });

  it("território sem pacote devolve null (ainda não há dados verificados)", () => {
    expect(getContentPack("salvador")).toBeNull();
  });
});

describe("caminhos de área", () => {
  it("o território ativo usa o alias da raiz", () => {
    expect(areaPath("gastronomia")).toBe("/gastronomia");
    expect(areaPath("gastronomia", undefined, ACTIVE_TERRITORY_ID)).toBe("/gastronomia");
  });

  it("outros territórios usam a URL canônica", () => {
    expect(areaPath("gastronomia", { tipo: "Pizzaria" }, "santa-cruz")).toBe(
      "/ba/salvador/santa-cruz/gastronomia?tipo=Pizzaria",
    );
    expect(AREAS.length).toBeGreaterThan(0);
  });
});
