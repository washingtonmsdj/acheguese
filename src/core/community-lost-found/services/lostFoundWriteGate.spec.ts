import { readFileSync } from "node:fs";

import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 22 — portão de escrita de achados e perdidos (LostFoundService).
//
// A auditoria: createPost/createComment eram a fronteira exportada do
// módulo e gravavam o input cru — tipo/categoria fora do conjunto,
// título/descricao fora da faixa e comentário vazio/gigante só morriam
// no banco (erro cru) ou nem morriam. O contrato é a interseção do que
// o sistema já declara: formulário (título 3–150, descrição ≤1000,
// categoria CATEGORIAS_LOSTFOUND, data yyyy-MM-dd), detalhe (comentário
// slice 500), banco (título 3–200, descrição 10–5000, comentário
// 1–1000) e trigger de hardening (≤4 imagens).

const insertCalls: Array<{ table: string; payload: unknown }> = [];

const fakePost = {
  id: "11111111-1111-4111-8111-111111111111",
  autor_id: "p1",
  tipo: "perdido",
  titulo: "Chaves perdidas",
  descricao: "Chaveiro azul com tres chaves",
  categoria: "chaves",
  resolvido: false,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};
const fakeComment = {
  id: "c1",
  post_id: fakePost.id,
  autor_id: "p1",
  conteudo: "Vi perto da praca",
  created_at: "2026-01-01T00:00:00Z",
};

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: (table: string) => ({
      insert: (payload: unknown) => {
        insertCalls.push({ table, payload });
        return {
          select: () => ({
            single: () =>
              Promise.resolve({
                data: table === "lost_found_comments" ? fakeComment : fakePost,
                error: null,
              }),
          }),
        };
      },
    }),
  },
}));

vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));
vi.mock("@/core/media/services/MediaService", () => ({
  mediaService: { uploadMediaAsset: vi.fn() },
}));

import {
  LOST_FOUND_COMMENT_MAX_LENGTH,
  LOST_FOUND_DESCRIPTION_MAX_LENGTH,
  LOST_FOUND_DESCRIPTION_MIN_LENGTH,
  LOST_FOUND_IMAGES_MAX,
  LOST_FOUND_TITLE_MAX_LENGTH,
  LOST_FOUND_TITLE_MIN_LENGTH,
  assertValidLostFoundCategory,
  assertValidLostFoundCommentContent,
  assertValidLostFoundDescription,
  assertValidLostFoundTitle,
  assertValidLostFoundTipo,
  sanitizeLostFoundDate,
  sanitizeLostFoundImages,
} from "@/core/community-lost-found/lostFoundWriteGate";
import { lostFoundService } from "@/core/community-lost-found/services/LostFoundService";
import { CATEGORIAS_LOSTFOUND } from "@/shared/validation/schemas/lostfound.schema";

const validPost = {
  tipo: "perdido" as const,
  titulo: "  Chaves perdidas  ",
  descricao: "  Chaveiro azul com tres chaves  ",
  categoria: "chaves",
  local_perdido: "  Praca central  ",
  data_perdido: "2026-01-02",
  imagens: [] as string[],
  location_id: "22222222-2222-4222-8222-222222222222",
};

describe("lostFoundWriteGate — puros", () => {
  it("constantes são a interseção formulário × banco declarada", () => {
    expect(LOST_FOUND_TITLE_MIN_LENGTH).toBe(3);
    expect(LOST_FOUND_TITLE_MAX_LENGTH).toBe(150);
    expect(LOST_FOUND_DESCRIPTION_MIN_LENGTH).toBe(10);
    expect(LOST_FOUND_DESCRIPTION_MAX_LENGTH).toBe(1000);
    expect(LOST_FOUND_COMMENT_MAX_LENGTH).toBe(500);
    expect(LOST_FOUND_IMAGES_MAX).toBe(4);
  });

  it("tipo: só perdido/achado do serviço (encontrado é do formulário)", () => {
    expect(assertValidLostFoundTipo("perdido")).toBe("perdido");
    expect(assertValidLostFoundTipo("achado")).toBe("achado");
    expect(() => assertValidLostFoundTipo("encontrado")).toThrow();
    expect(() => assertValidLostFoundTipo("")).toThrow();
    expect(() => assertValidLostFoundTipo(undefined)).toThrow();
  });

  it("título: apara e julga 3–150", () => {
    expect(assertValidLostFoundTitle("  Chaves perdidas  ")).toBe("Chaves perdidas");
    expect(() => assertValidLostFoundTitle("ab")).toThrow();
    expect(() => assertValidLostFoundTitle("   ")).toThrow();
    expect(() => assertValidLostFoundTitle("x".repeat(151))).toThrow();
    expect(() => assertValidLostFoundTitle(42)).toThrow();
  });

  it("descrição: julga 10–1000 (o banco exige mínimo; o formulário, o teto)", () => {
    expect(assertValidLostFoundDescription("  Chaveiro azul com tres chaves  ")).toBe(
      "Chaveiro azul com tres chaves",
    );
    expect(() => assertValidLostFoundDescription("")).toThrow();
    expect(() => assertValidLostFoundDescription("curta")).toThrow();
    expect(() => assertValidLostFoundDescription("x".repeat(1001))).toThrow();
    expect(() => assertValidLostFoundDescription(undefined)).toThrow();
  });

  it("categoria: só o conjunto do app; a divergência com o CHECK do banco é declarada", () => {
    for (const id of CATEGORIAS_LOSTFOUND) {
      expect(assertValidLostFoundCategory(id)).toBe(id);
    }
    expect(() => assertValidLostFoundCategory("eletronicos")).toThrow();
    expect(() => assertValidLostFoundCategory("")).toThrow();
    // Dívida declarada: o CHECK de criação do banco usa outro
    // vocabulário (documento/eletrônico/roupa/acessório) — fechar a
    // divergência é decisão do dono, não desta onda.
    const creation = readFileSync(
      "supabase/migrations/20260419100000_create_lost_found_system.sql",
      "utf8",
    );
    expect(creation).toContain("'eletrônico'");
    expect(CATEGORIAS_LOSTFOUND).toContain("celular");
  });

  it("data: só yyyy-MM-dd real; imagens: até 4 strings não vazias", () => {
    expect(sanitizeLostFoundDate(undefined)).toBeUndefined();
    expect(sanitizeLostFoundDate("2026-01-02")).toBe("2026-01-02");
    expect(() => sanitizeLostFoundDate("02/01/2026")).toThrow();
    expect(() => sanitizeLostFoundDate("2026-02-30")).toThrow();
    expect(sanitizeLostFoundImages(undefined)).toBeUndefined();
    expect(sanitizeLostFoundImages(["a", "b"])).toEqual(["a", "b"]);
    expect(() => sanitizeLostFoundImages(["a", "b", "c", "d", "e"])).toThrow();
    expect(() => sanitizeLostFoundImages([""])).toThrow();
    expect(() => sanitizeLostFoundImages("a")).toThrow();
  });

  it("comentário: apara e julga 1–500", () => {
    expect(assertValidLostFoundCommentContent("  Vi perto da praca  ")).toBe(
      "Vi perto da praca",
    );
    expect(() => assertValidLostFoundCommentContent("   ")).toThrow();
    expect(() => assertValidLostFoundCommentContent("x".repeat(501))).toThrow();
    expect(() => assertValidLostFoundCommentContent(null)).toThrow();
  });
});

describe("LostFoundService — escrita julgada antes do insert", () => {
  beforeEach(() => {
    insertCalls.length = 0;
  });

  it("post válido grava os valores saneados", async () => {
    const created = await lostFoundService.createPost(validPost);
    expect(created).not.toBeNull();
    expect(insertCalls).toHaveLength(1);
    expect(insertCalls[0].table).toBe("lost_found_posts");
    const payload = (insertCalls[0].payload as Array<Record<string, unknown>>)[0];
    expect(payload).toMatchObject({
      tipo: "perdido",
      titulo: "Chaves perdidas",
      descricao: "Chaveiro azul com tres chaves",
      categoria: "chaves",
      local_perdido: "Praca central",
      data_perdido: "2026-01-02",
    });
  });

  it("post sujo NÃO grava (tipo, título, descrição, categoria, imagens)", async () => {
    for (const patch of [
      { tipo: "encontrado" },
      { titulo: "ab" },
      { titulo: "x".repeat(151) },
      { descricao: "" },
      { descricao: "curta" },
      { descricao: "x".repeat(1001) },
      { categoria: "categoria-inventada" },
      { imagens: ["a", "b", "c", "d", "e"] },
      { data_perdido: "2026-02-30" },
      { location_id: "nao-e-uuid" },
    ]) {
      const created = await lostFoundService.createPost({
        ...validPost,
        ...patch,
      } as never);
      expect(created).toBeNull();
    }
    expect(insertCalls).toHaveLength(0);
  });

  it("comentário válido grava saneado; vazio/gigante/sem post NÃO gravam", async () => {
    const created = await lostFoundService.createComment({
      post_id: fakePost.id,
      conteudo: "  Vi perto da praca  ",
    });
    expect(created).not.toBeNull();
    const payload = (insertCalls[0].payload as Array<Record<string, unknown>>)[0];
    expect(payload).toEqual({ post_id: fakePost.id, conteudo: "Vi perto da praca" });

    insertCalls.length = 0;
    for (const input of [
      { post_id: fakePost.id, conteudo: "   " },
      { post_id: fakePost.id, conteudo: "x".repeat(501) },
      { post_id: "", conteudo: "Vi perto da praca" },
      { post_id: "nao-e-uuid", conteudo: "Vi perto da praca" },
    ]) {
      expect(await lostFoundService.createComment(input)).toBeNull();
    }
    expect(insertCalls).toHaveLength(0);
  });
});

describe("fiação — o serviço julga pelos puros", () => {
  const serviceSource = readFileSync(
    "src/core/community-lost-found/services/LostFoundService.ts",
    "utf8",
  );

  it("createPost/createComment passam pelo portão antes do insert", () => {
    expect(serviceSource).toContain("assertValidLostFoundTitle");
    expect(serviceSource).toContain("assertValidLostFoundDescription");
    expect(serviceSource).toContain("assertValidLostFoundCategory");
    expect(serviceSource).toContain("assertValidLostFoundCommentContent");
    expect(serviceSource).toContain("sanitizeLostFoundImages");
  });
});
