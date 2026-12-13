import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  assertValidClassifiedDescription,
  assertValidClassifiedPhotos,
  assertValidClassifiedTitle,
  assertValidClassifiedUpdateStatus,
  CLASSIFIED_DESCRIPTION_MAX_LENGTH,
  CLASSIFIED_PHOTOS_MAX_COUNT,
  CLASSIFIED_TITLE_MAX_LENGTH,
  sanitizeClassifiedPhotos,
  toClassifiedInsert,
  toClassifiedUpdate,
} from "../classifieds.write-model";
import {
  mapClassifiedReadModel,
  type ClassifiedReadRow,
} from "../classifieds.read-model";
import type { CreateClassifiedInput } from "../types";

/**
 * Onda 31 — titulo, descricao, fotos e status do classificado com
 * portao de escrita. As ondas 1–30 fecharam preco (write-model),
 * comentario (28), denuncias (26) e todas as escritas da vaga —
 * mas o corpo do anuncio nunca passou por nenhuma onda:
 * toClassifiedInsert/toClassifiedUpdate repassavam title,
 * description, photos e status crus pro banco. Titulo vazio
 * persistia (a coluna nasceu TEXT NOT NULL DEFAULT ''), texto
 * gigante persistia, fotos nao-array/nao-string/acima do teto
 * persistiam no JSONB e status fora do contrato so morria no
 * enum do banco com erro cru.
 * O banco nao declara os tetos (criacao em 20260418050000, sem
 * CHECK de comprimento): quem declara e o proprio modulo —
 * CLASSIFIED_FORM_LIMITS do formulario de publicacao (titulo
 * 100, descricao 2000, fotos 10). Os minimos de UX da criacao
 * (titulo 5, descricao 10) nao sao o contrato compartilhado: a
 * edicao so exige nao-vazio, entao o portao adota a intersecao.
 * Condicao fica fora por divida declarada e travada abaixo: o
 * formulario de criacao escreve novo/seminovo/usado, o de edicao
 * escreve texto livre e a linhagem declara o enum item_condition
 * (new/like_new/good/fair/poor) — nenhum portao unico e honesto
 * sem inventar mapeamento ou quebrar chamador vivo.
 */

const createMigration = readFileSync(
  "supabase/migrations/20260418050000_create_classifieds_professional_domain.sql",
  "utf8",
);
const formLimitsSource = readFileSync(
  "src/modules/classifieds/constants/form-limits.ts",
  "utf8",
);
const formSectionsSource = readFileSync(
  "src/modules/classifieds/pages/NovoClassificadoPageSections.tsx",
  "utf8",
);
const writeModelSource = readFileSync(
  "src/core/classifieds/services/classifieds.write-model.ts",
  "utf8",
);
const readModelSource = readFileSync(
  "src/core/classifieds/services/classifieds.read-model.ts",
  "utf8",
);

const base: CreateClassifiedInput = {
  title: "Mesa de madeira",
  description: "Mesa em bom estado",
  price: 350,
  category: "moveis",
  condition: "good",
  photos: ["https://cdn.example.com/mesa.jpg"],
  location_id: "loc-1",
};

const photo = (n: number) => `https://cdn.example.com/foto-${n}.jpg`;

describe("classifiedWriteGate onda31 — contrato e o do proprio sistema", () => {
  it("tetos sao os declarados pelo formulario do modulo (100/2000/10)", () => {
    expect(formLimitsSource).toContain("MAX_TITLE: 100");
    expect(formLimitsSource).toContain("MAX_DESCRIPTION: 2000");
    expect(formLimitsSource).toContain("MAX_PHOTOS: 10");
    expect(CLASSIFIED_TITLE_MAX_LENGTH).toBe(100);
    expect(CLASSIFIED_DESCRIPTION_MAX_LENGTH).toBe(2000);
    expect(CLASSIFIED_PHOTOS_MAX_COUNT).toBe(10);
  });

  it("banco nao declara teto de titulo/descricao/fotos (sem CHECK)", () => {
    expect(createMigration).toContain("ADD COLUMN title TEXT NOT NULL");
    expect(createMigration).toContain("ADD COLUMN photos JSONB");
    expect(createMigration).not.toContain("char_length");
  });

  it("divida da condicao travada: formulario escreve PT, banco declara enum EN", () => {
    expect(formSectionsSource).toContain('{ id: "novo"');
    expect(formSectionsSource).toContain('{ id: "seminovo"');
    expect(formSectionsSource).toContain('{ id: "usado"');
    expect(createMigration).toContain("CREATE TYPE item_condition AS ENUM");
    expect(createMigration).toContain("'like_new'");
    expect(createMigration).not.toContain("usado");
    // Sem portao de condicao nesta onda: o write-model repassa o
    // campo — mapear ou julgar inventaria semantica.
    expect(writeModelSource).toContain("condition: input.condition");
    expect(writeModelSource).toContain("update.condition = input.condition");
  });
});

describe("classifiedWriteGate onda31 — titulo e descricao", () => {
  it("grava aparado e aceita o teto exato", () => {
    const insert = toClassifiedInsert(
      "u1",
      {
        ...base,
        title: `  ${"a".repeat(100)}  `,
        description: `  ${"b".repeat(2000)}  `,
      },
      "mesa",
    );
    expect(insert.title).toBe("a".repeat(100));
    expect(insert.description).toBe("b".repeat(2000));
    expect(assertValidClassifiedTitle("  Mesa  ")).toBe("Mesa");
    expect(assertValidClassifiedDescription("  Descricao  ")).toBe(
      "Descricao",
    );
  });

  it("recusa vazio/branco/nao-string/acima do teto na criacao e na edicao", () => {
    for (const title of ["", "   ", "a".repeat(101), 42, null]) {
      expect(() =>
        toClassifiedInsert(
          "u1",
          { ...base, title: title as string },
          "mesa",
        ),
      ).toThrow("O titulo do classificado");
      expect(() =>
        toClassifiedUpdate({ title: title as string }),
      ).toThrow("O titulo do classificado");
    }
    for (const description of ["", "   ", "b".repeat(2001), 42, null]) {
      expect(() =>
        toClassifiedInsert(
          "u1",
          { ...base, description: description as string },
          "mesa",
        ),
      ).toThrow("A descricao do classificado");
      expect(() =>
        toClassifiedUpdate({ description: description as string }),
      ).toThrow("A descricao do classificado");
    }
  });
});

describe("classifiedWriteGate onda31 — fotos", () => {
  it("saneia brancas/duplicadas e grava a lista provada", () => {
    const photos = assertValidClassifiedPhotos([
      `  ${photo(1)}  `,
      "",
      "   ",
      photo(1),
      photo(2),
    ]);
    expect(photos).toEqual([photo(1), photo(2)]);
    expect(
      toClassifiedInsert("u1", { ...base, photos: [photo(1), photo(1)] }, "m")
        .photos,
    ).toEqual([photo(1)]);
    expect(sanitizeClassifiedPhotos("nao-array")).toEqual([]);
  });

  it("recusa nao-array, item nao-string e acima do teto", () => {
    expect(() => assertValidClassifiedPhotos("foto.jpg")).toThrow(
      "As fotos do classificado sao invalidas.",
    );
    expect(() => assertValidClassifiedPhotos([photo(1), 42])).toThrow(
      "As fotos do classificado sao invalidas.",
    );
    const eleven = Array.from({ length: 11 }, (_, i) => photo(i + 1));
    expect(() => assertValidClassifiedPhotos(eleven)).toThrow(
      "no maximo 10 fotos",
    );
    expect(() =>
      toClassifiedUpdate({ photos: eleven }),
    ).toThrow("no maximo 10 fotos");
    const ten = Array.from({ length: 10 }, (_, i) => photo(i + 1));
    expect(assertValidClassifiedPhotos(ten)).toEqual(ten);
  });

  it("leitura exibe no maximo o teto de fotos", () => {
    const row = {
      id: "classified-1",
      title: "Mesa de madeira",
      titulo: null,
      description: "Mesa em bom estado",
      price: 350,
      category: "moveis",
      category_id: "category-1",
      subcategory_id: "subcategory-1",
      condition: "good",
      // A leitura resolve referencias de midia: caminho absoluto
      // local e a forma que atravessa o resolvedor neste fixture.
      photos: Array.from({ length: 12 }, (_, i) => `/fotos/foto-${i + 1}.jpg`),
      seller_id: "seller-1",
      profile_id: null,
      slug: "mesa-de-madeira",
      public_id: "abc12345",
      location_id: "location-1",
      status: "active",
      is_active: true,
      is_featured: false,
      latitude: -12.99,
      longitude: -38.45,
      point: null,
      reach: "local",
      created_at: "2026-07-17T10:00:00Z",
      updated_at: "2026-07-17T10:00:00Z",
      seller: { name: "Ana", avatar_url: null },
      territory: {
        id: "location-1",
        name: "Pituba",
        slug: "pituba",
        type: "district",
        parent_id: "salvador-1",
        geographic_path: "/br/ba/salvador/pituba",
      },
      classified_categories: { slug: "moveis" },
      classified_subcategories: { slug: "mesas" },
    } as unknown as ClassifiedReadRow;

    expect(mapClassifiedReadModel(row).photos).toHaveLength(10);
    expect(readModelSource).toContain("CLASSIFIED_PHOTOS_MAX_COUNT");
  });
});

describe("classifiedWriteGate onda31 — status da edicao", () => {
  it("aceita so o contrato do tipo (active/inactive/sold)", () => {
    for (const status of ["active", "inactive", "sold"] as const) {
      expect(toClassifiedUpdate({ status }).status).toBe(status);
      expect(assertValidClassifiedUpdateStatus(status)).toBe(status);
    }
  });

  it("recusa status fora do contrato em vez do erro cru do enum", () => {
    for (const status of ["pending", "rejected", "expired", "deleted", ""]) {
      expect(() =>
        toClassifiedUpdate({
          status: status as "active",
        }),
      ).toThrow("O status do classificado e invalido.");
    }
    // Criacao segue nascendo active, sem status do chamador.
    expect(toClassifiedInsert("u1", base, "mesa").status).toBe("active");
  });
});
