import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  assertValidVagaStringList,
  sanitizeStringList,
  VAGA_JORNADA_MAX_LENGTH,
  VAGA_LIST_ITEM_MAX_LENGTH,
} from "../vagaQuantityExpiry";
import { assertValidVagaWrite } from "../vagas.mapper";

/**
 * Onda 30 — listas de textos da vaga com portao de escrita.
 * As ondas 9–29 fecharam salario, quantidade, datas, URLs, contatos,
 * textos livres, SEO, slug, os oito enums, as denuncias dos tres
 * dominios, o comentario de classificado e a avaliacao — mas as cinco
 * listas da vaga (tags, beneficios, requisitos, diferenciais e
 * responsabilidades) nunca passaram por nenhuma onda: o portao de
 * escrita (assertValidVagaWrite) nem conhecia os campos e create/
 * update gravavam as listas cruas. Nao-array quebrava no tipo da
 * coluna com erro cru; item nao-string, vazio, duplicado ou gigante
 * persistia — e a leitura (onda 13, sanitizeStringList) descartava
 * parte em silencio, fingindo que o dado gravado era outro, sem nem
 * teto por item (o item gigante renderizava inteiro).
 * O contrato no banco: as cinco colunas nasceram TEXT[] NOT NULL
 * DEFAULT '{}' sem CHECK nenhuma de item ou contagem (tags e
 * beneficios em 20260416110000; requisitos, diferenciais e
 * responsabilidades em 20260920004231) — nenhuma migration nova.
 * Nenhum numero novo: o teto por item (1000) e o generico dos
 * textos curtos de apoio do modulo (onda 18); contagem nao ganha
 * teto porque o sistema nao declara nenhum (o formulario de
 * publicacao so faz trim + sem duplicadas, via addUniqueListItem).
 */

const createMigration = readFileSync(
  "supabase/migrations/20260416110000_create_vagas.sql",
  "utf8",
);
const reconcileMigration = readFileSync(
  "supabase/migrations/20260920004231_reconcile_vagas_runtime_mvp.sql",
  "utf8",
);
const serviceSource = readFileSync(
  "src/core/classifieds/jobs/services/VagasService.ts",
  "utf8",
);
const mapperSource = readFileSync(
  "src/core/classifieds/jobs/services/vagas.mapper.ts",
  "utf8",
);

const LIST_FIELDS = [
  "tags",
  "beneficios",
  "requisitos",
  "diferenciais",
  "responsabilidades",
] as const;

describe("vagaStringLists onda30 — contrato e o do proprio sistema", () => {
  it("teto por item e o generico dos textos curtos do modulo (1000)", () => {
    expect(VAGA_LIST_ITEM_MAX_LENGTH).toBe(1000);
    expect(VAGA_LIST_ITEM_MAX_LENGTH).toBe(VAGA_JORNADA_MAX_LENGTH);
  });

  it("as cinco colunas nasceram TEXT[] sem CHECK de item ou contagem", () => {
    expect(createMigration).toContain("tags TEXT[] NOT NULL DEFAULT '{}'");
    expect(createMigration).toContain("beneficios TEXT[] NOT NULL DEFAULT '{}'");
    for (const coluna of ["requisitos", "diferenciais", "responsabilidades"]) {
      expect(reconcileMigration).toContain(
        `ADD COLUMN IF NOT EXISTS ${coluna} text[] NOT NULL DEFAULT '{}'::text[]`,
      );
    }
    for (const fonte of [createMigration, reconcileMigration]) {
      expect(fonte).not.toMatch(/array_length|cardinality/);
    }
  });
});

describe("vagaStringLists onda30 — sanitizeStringList (leitura e escrita)", () => {
  it("preserva a lista valida, com trim e sem duplicadas (contrato da onda 13)", () => {
    expect(sanitizeStringList([" React ", "Excel", "React", ""])).toEqual([
      "React",
      "Excel",
    ]);
  });

  it("descarta nao-strings e nao-array vira []", () => {
    expect(sanitizeStringList(["ok", 42, null, { x: 1 }])).toEqual(["ok"]);
    expect(sanitizeStringList("texto")).toEqual([]);
    expect(sanitizeStringList(undefined)).toEqual([]);
  });

  it("item gigante corta no teto — nao renderiza nem persiste inteiro", () => {
    const gigante = "a".repeat(VAGA_LIST_ITEM_MAX_LENGTH + 500);
    const [item] = sanitizeStringList([gigante]);
    expect(item).toHaveLength(VAGA_LIST_ITEM_MAX_LENGTH);
  });
});

describe("vagaStringLists onda30 — portao de escrita", () => {
  it("ausencia (update parcial) e lista valida passam", () => {
    expect(() => assertValidVagaStringList(undefined, "tags")).not.toThrow();
    expect(() => assertValidVagaStringList([], "tags")).not.toThrow();
    expect(() => assertValidVagaStringList(["a", "b"], "tags")).not.toThrow();
  });

  it("branco e duplicada nao recusam — a gravacao saneada os remove", () => {
    expect(() => assertValidVagaStringList(["", "  ", "x", "x"], "tags")).not.toThrow();
  });

  it("nao-array e null recusam nomeando o campo", () => {
    expect(() => assertValidVagaStringList("texto", "tags")).toThrow(
      "A lista de tags da vaga e invalida",
    );
    expect(() => assertValidVagaStringList(null, "beneficios")).toThrow(
      "A lista de beneficios da vaga e invalida",
    );
  });

  it("item nao-string recusa", () => {
    expect(() => assertValidVagaStringList(["ok", 42], "requisitos")).toThrow(
      "cada item precisa ser um texto",
    );
  });

  it("item no teto passa; acima do teto recusa", () => {
    const noTeto = "a".repeat(VAGA_LIST_ITEM_MAX_LENGTH);
    expect(() => assertValidVagaStringList([noTeto], "tags")).not.toThrow();
    expect(() => assertValidVagaStringList([`${noTeto}a`], "tags")).toThrow(
      "no maximo 1000 caracteres",
    );
  });

  it("assertValidVagaWrite julga os cinco campos", () => {
    for (const campo of LIST_FIELDS) {
      expect(() =>
        assertValidVagaWrite({ [campo]: "nao-e-lista" }),
      ).toThrow("da vaga e invalida");
      expect(() =>
        assertValidVagaWrite({ [campo]: ["item valido"] }),
      ).not.toThrow();
    }
    expect(() => assertValidVagaWrite({})).not.toThrow();
  });
});

describe("vagaStringLists onda30 — fiacao", () => {
  it("o portao chama o assert das cinco listas", () => {
    for (const campo of LIST_FIELDS) {
      expect(mapperSource).toContain(
        `assertValidVagaStringList(input.${campo}, "${campo}")`,
      );
    }
  });

  it("create e update gravam a lista saneada, nunca a crua", () => {
    for (const campo of LIST_FIELDS) {
      expect(serviceSource).toContain(`sanitizeStringList(vagaData.${campo})`);
      expect(serviceSource).toContain(`sanitizeStringList(updates.${campo})`);
      expect(serviceSource).not.toContain(`${campo}: vagaData.${campo},`);
      expect(serviceSource).not.toContain(`dbRow.${campo} = updates.${campo};`);
    }
  });
});
