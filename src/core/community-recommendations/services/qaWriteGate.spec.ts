import { readFileSync } from "node:fs";

import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 21 — portão de escrita do Q&A da comunidade (CommunityQAService).
//
// A auditoria: createQuestion/createAnswer eram a fronteira exportada do
// módulo e só faziam `.trim()` — título vazio ou gigante, descrição gigante,
// categoria fora do conjunto canônico e resposta gigante/vazia passavam
// pelo serviço e gravavam crus. O contrato já existia, declarado pelo
// próprio módulo em três lugares que concordam:
// - o formulário (RecomendacaoForm: título maxLength 200 com slice(0,200),
//   descrição maxLength 500 com slice(0,500); AnswerForm: resposta
//   slice(0,500));
// - o prefill da taxonomia (buildRecommendationPrefillFromSearchParams:
//   slice(0,200)/slice(0,500) e categoria julgada por
//   RECOMMENDATION_CATEGORY_SET);
// - o seletor de categoria só oferece RECOMMENDATION_CATEGORY_IDS (7 ids)
//   e os filtros da lista só casam esses ids (+ "todos") — categoria fora
//   do conjunto nasce órfã: nunca aparece filtrada e o detalhe cai no
//   rótulo de fallback "outros".
// O banco não salva a escrita: community_questions.title/description/
// category e question_answers.content são TEXT sem CHECK de comprimento
// na linhagem (title/description/category são até nullable nos tipos
// gerados). Quem chama o serviço direto furava tudo isso.

const insertCalls: Array<{ table: string; payload: Record<string, unknown> }> = [];

const fakeRow = {
  id: "q1",
  title: "Titulo",
  description: "",
  category: "services",
  answers_count: 0,
  resolved: false,
  created_at: "2026-01-01T00:00:00Z",
  author_profile_id: "p1",
  location_id: "loc1",
  question_id: "q1",
  content: "texto",
  likes_count: 0,
  is_best_answer: false,
  professional_id: null,
  business_id: null,
};

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: (table: string) => ({
      insert: (payload: Record<string, unknown>) => {
        insertCalls.push({ table, payload });
        return {
          select: () => ({
            single: () => Promise.resolve({ data: fakeRow, error: null }),
          }),
        };
      },
    }),
  },
}));

vi.mock("@/shared/utils/errorTracking", () => ({ trackError: vi.fn() }));
vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: { getProfilesSummary: vi.fn(async () => []) },
}));
vi.mock("@/core/professional/services/ProfessionalService", () => ({
  ProfessionalService: { getProfessionalsByIds: vi.fn(async () => []) },
}));
vi.mock("@/core/business/services/BusinessService", () => ({
  BusinessService: { getBusinessesByIds: vi.fn(async () => []) },
}));

import {
  ANSWER_CONTENT_MAX_LENGTH,
  QUESTION_DESCRIPTION_MAX_LENGTH,
  QUESTION_TITLE_MAX_LENGTH,
  assertValidAnswerContent,
  assertValidAnswerQuestionId,
  assertValidQuestionCategory,
  assertValidQuestionTitle,
  sanitizeQuestionDescription,
} from "@/core/community-recommendations/qaWriteGate";
import { CommunityQAService } from "@/core/community-recommendations/services/CommunityQAService";
import { RECOMMENDATION_CATEGORY_IDS } from "@/shared/taxonomy/recommendations";

describe("qaWriteGate — puros", () => {
  it("constantes são os números declarados pelo formulário/taxonomia", () => {
    expect(QUESTION_TITLE_MAX_LENGTH).toBe(200);
    expect(QUESTION_DESCRIPTION_MAX_LENGTH).toBe(500);
    expect(ANSWER_CONTENT_MAX_LENGTH).toBe(500);
  });

  it("título: apara e aceita o válido, recusa vazio/gigante/não-string", () => {
    expect(assertValidQuestionTitle("  Alguém indica um eletricista?  ")).toBe(
      "Alguém indica um eletricista?",
    );
    expect(assertValidQuestionTitle("x".repeat(200))).toHaveLength(200);
    expect(() => assertValidQuestionTitle("   ")).toThrow();
    expect(() => assertValidQuestionTitle("")).toThrow();
    expect(() => assertValidQuestionTitle("x".repeat(201))).toThrow();
    expect(() => assertValidQuestionTitle(undefined)).toThrow();
    expect(() => assertValidQuestionTitle(42)).toThrow();
  });

  it("descrição: opcional — ausência vira vazia; gigante/não-string recusa", () => {
    expect(sanitizeQuestionDescription(undefined)).toBe("");
    expect(sanitizeQuestionDescription(null)).toBe("");
    expect(sanitizeQuestionDescription("  detalhes  ")).toBe("detalhes");
    expect(sanitizeQuestionDescription("x".repeat(500))).toHaveLength(500);
    expect(() => sanitizeQuestionDescription("x".repeat(501))).toThrow();
    expect(() => sanitizeQuestionDescription(42)).toThrow();
  });

  it("categoria: só o conjunto canônico da taxonomia", () => {
    for (const id of RECOMMENDATION_CATEGORY_IDS) {
      expect(assertValidQuestionCategory(id)).toBe(id);
    }
    expect(() => assertValidQuestionCategory("servicos")).toThrow();
    expect(() => assertValidQuestionCategory("")).toThrow();
    expect(() => assertValidQuestionCategory(undefined)).toThrow();
  });

  it("resposta: apara e aceita a válida, recusa vazia/gigante/não-string", () => {
    expect(assertValidAnswerContent("  Indico o seu Zé.  ")).toBe("Indico o seu Zé.");
    expect(assertValidAnswerContent("x".repeat(500))).toHaveLength(500);
    expect(() => assertValidAnswerContent("   ")).toThrow();
    expect(() => assertValidAnswerContent("x".repeat(501))).toThrow();
    expect(() => assertValidAnswerContent(null)).toThrow();
  });

  it("question_id da resposta: presença obrigatória", () => {
    expect(assertValidAnswerQuestionId("q1")).toBe("q1");
    expect(() => assertValidAnswerQuestionId("")).toThrow();
    expect(() => assertValidAnswerQuestionId("   ")).toThrow();
    expect(() => assertValidAnswerQuestionId(undefined)).toThrow();
  });
});

describe("CommunityQAService — escrita julgada antes do insert", () => {
  beforeEach(() => {
    insertCalls.length = 0;
  });

  it("pergunta válida grava os valores saneados", async () => {
    const created = await CommunityQAService.createQuestion({
      titulo: "  Alguém indica um eletricista?  ",
      description: "  Preciso pra hoje.  ",
      category: "services",
      location_id: "loc1",
    });
    expect(created).not.toBeNull();
    expect(insertCalls).toHaveLength(1);
    expect(insertCalls[0].table).toBe("community_questions");
    expect(insertCalls[0].payload).toMatchObject({
      title: "Alguém indica um eletricista?",
      description: "Preciso pra hoje.",
      category: "services",
      location_id: "loc1",
    });
  });

  it("pergunta sem descrição grava descrição vazia, sem quebrar", async () => {
    const created = await CommunityQAService.createQuestion({
      titulo: "Alguém indica um eletricista?",
      description: undefined as unknown as string,
      category: "outros",
      location_id: "loc1",
    });
    expect(created).not.toBeNull();
    expect(insertCalls[0].payload.description).toBe("");
  });

  it("título vazio/gigante e categoria fora do conjunto NÃO gravam", async () => {
    for (const input of [
      { titulo: "   ", description: "", category: "services", location_id: "loc1" },
      { titulo: "x".repeat(201), description: "", category: "services", location_id: "loc1" },
      { titulo: "Pergunta?", description: "", category: "categoria-inventada", location_id: "loc1" },
      { titulo: "Pergunta?", description: "x".repeat(501), category: "services", location_id: "loc1" },
    ]) {
      const created = await CommunityQAService.createQuestion(input);
      expect(created).toBeNull();
    }
    expect(insertCalls).toHaveLength(0);
  });

  it("resposta válida grava o texto saneado", async () => {
    const created = await CommunityQAService.createAnswer({
      question_id: "q1",
      texto: "  Indico o seu Zé.  ",
    });
    expect(created).not.toBeNull();
    expect(insertCalls).toHaveLength(1);
    expect(insertCalls[0].table).toBe("question_answers");
    expect(insertCalls[0].payload).toMatchObject({
      question_id: "q1",
      content: "Indico o seu Zé.",
    });
  });

  it("resposta vazia/gigante e sem pergunta NÃO gravam", async () => {
    for (const input of [
      { question_id: "q1", texto: "   " },
      { question_id: "q1", texto: "x".repeat(501) },
      { question_id: "", texto: "Indico o seu Zé." },
    ]) {
      const created = await CommunityQAService.createAnswer(input);
      expect(created).toBeNull();
    }
    expect(insertCalls).toHaveLength(0);
  });
});

describe("fiação — o serviço julga pelos puros, sem trim cru", () => {
  const serviceSource = readFileSync(
    "src/core/community-recommendations/services/CommunityQAService.ts",
    "utf8",
  );

  it("createQuestion/createAnswer passam pelo portão antes do insert", () => {
    expect(serviceSource).toContain("assertValidQuestionTitle");
    expect(serviceSource).toContain("sanitizeQuestionDescription");
    expect(serviceSource).toContain("assertValidQuestionCategory");
    expect(serviceSource).toContain("assertValidAnswerContent");
    expect(serviceSource).toContain("assertValidAnswerQuestionId");
  });

  it("os inserts não usam mais o trim cru da entrada", () => {
    expect(serviceSource).not.toContain("input.titulo.trim()");
    expect(serviceSource).not.toContain("input.description.trim()");
    expect(serviceSource).not.toContain("input.texto.trim()");
  });
});
