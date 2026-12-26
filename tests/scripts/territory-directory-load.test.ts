import { describe, expect, it } from "vitest";

import { BUSINESSES } from "../../src/app/pages/nordeste/territoryData";
import {
  buildDirectoryLoad,
  renderDirectoryLoadSql,
  splitAddress,
} from "../../tools/seeds/territory-directory-load";

const { rows, outsideHoods } = buildDirectoryLoad(BUSINESSES);
const sql = renderDirectoryLoadSql(rows, "diretorio@exemplo.test");

describe("carga das empresas do portal", () => {
  it("leva todas as empresas dos bairros e deixa fora quem só atende a região", () => {
    expect(rows.length + outsideHoods.length).toBe(BUSINESSES.length);
    expect(outsideHoods.every((business) => business.hood === "complexo")).toBe(true);
    expect(new Set(rows.map((row) => row.listing_id)).size).toBe(rows.length);
    expect(new Set(rows.map((row) => row.slug)).size).toBe(rows.length);
  });

  it("não afirma o que o levantamento não sabe", () => {
    expect(sql).not.toMatch(/opening_hours|rating|total_reviews|'whatsapp'|latitude/);
    expect(sql).toContain("'custody_status', 'directory_unclaimed'");
    // Segundo marcador de "sem dono" que a aprovação do dono não apaga.
    expect(sql).not.toContain("public_record_provenance_status");
    expect(sql).not.toMatch(/\b(?:UPDATE|DELETE FROM|TRUNCATE|DROP)\b/);
  });

  it("telefone só entra no canal de contato", () => {
    expect(sql.match(/item\.phone/g)).toHaveLength(2);
    expect(sql).toContain("VALUES (v_business, 'phone', item.phone, 'authenticated')");
  });

  it("separa rua, número e complemento sem adivinhar", () => {
    expect(splitAddress("Rua Onze de Novembro, 780-E, Loja Térreo")).toEqual({
      street: "Rua Onze de Novembro",
      number: "780-E",
      complement: "Loja Térreo",
    });
    expect(splitAddress("Rua Emídio Pio")).toEqual({
      street: "Rua Emídio Pio",
      number: null,
      complement: null,
    });
    expect(splitAddress("4 lojas: L01 Santa Cruz (Praça do Elite)")).toEqual({
      street: null,
      number: null,
      complement: null,
    });
  });

  it("aspas no e-mail não escapam do SQL", () => {
    expect(renderDirectoryLoadSql([], "a'b@x.test")).toContain("lower('a''b@x.test')");
  });
});
