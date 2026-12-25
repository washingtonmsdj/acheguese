/**
 * CommunityQAService — SSOT para perguntas e respostas da comunidade
 *
 * Perguntas: community_questions (type='question') com location_id NOT NULL
 * Respostas: question_answers — tabela canônica, sem dependência de comments
 * Likes de respostas: question_answer_likes
 * Território: location_id obrigatório — NOT NULL no banco
 */

import { supabase } from "@/integrations/supabase";
import { trackError } from "@/shared/utils/errorTracking";
import {
  buildSafeOrILikeFilter,
  sanitizeForILike,
} from "@/shared/utils/sqlSanitization";
import { profileService } from "@/core/profiles/services/ProfileService";
import { ProfessionalService } from "@/core/professional/services/ProfessionalService";
import { BusinessService } from "@/core/business/services/BusinessService";
import type {
  CommunityQuestion,
  CommunityQuestionPage,
  CommunityAnswer,
  CommunityAnswerPage,
  CreateAnswerInput,
  CreateQuestionInput,
  QuestionFilters,
  MentionResult,
} from "@/core/community-recommendations/qa-types";
import {
  assertValidAnswerContent,
  assertValidAnswerQuestionId,
  assertValidQuestionCategory,
  assertValidQuestionTitle,
  sanitizeQuestionDescription,
} from "@/core/community-recommendations/qaWriteGate";

interface QuestionLocationRow {
  id: string;
  name: string;
  type?: string;
}

interface CommunityQuestionRow {
  id: string;
  title: string | null;
  description: string | null;
  category: string | null;
  answers_count: number | null;
  resolved: boolean | null;
  created_at: string;
  author_profile_id: string;
  location_id: string | null;
  location?: QuestionLocationRow | null;
}

interface QuestionAnswerRow {
  id: string;
  question_id: string;
  content: string;
  likes_count: number | null;
  is_best_answer: boolean | null;
  created_at: string;
  author_profile_id: string;
  professional_id: string | null;
  business_id: string | null;
}

interface QuestionAnswerLikeRow {
  answer_id: string;
}

interface MentionProfessional {
  id: string;
  name: string;
  category?: string;
  service?: string;
  rating?: number;
}

interface MentionBusiness {
  id: string;
  name: string;
  category?: string;
  slug?: string;
  neighborhood?: string;
}

/** Tamanho da página de respostas do detalhe (SSOT do truncamento). */
export const QA_ANSWERS_PAGE_SIZE = 100;

export class CommunityQAService {
  // ── Perguntas ──────────────────────────────────────────────────────────────

  static async getQuestionById(
    questionId: string,
  ): Promise<CommunityQuestion | null> {
    try {
      const { data, error } = await supabase
        .from("community_questions")
        .select("*, location:locations(id, name, type)")
        .eq("id", questionId)
        .eq("type", "question")
        .maybeSingle<CommunityQuestionRow>();

      if (error) throw error;
      if (!data) return null;

      const profiles = await profileService.getProfilesSummary([data.author_profile_id]);
      const autor = profiles[0]
        ? { id: profiles[0].id, name: profiles[0].displayName, avatar_url: profiles[0].avatarUrl }
        : null;

      return {
        id: data.id,
        titulo: data.title || "",
        description: data.description || "",
        category: data.category || "geral",
        respostas_count: data.answers_count || 0,
        resolved: data.resolved || false,
        created_at: data.created_at,
        autor_id: data.author_profile_id,
        location_id: data.location_id,
        location: data.location || null,
        autor,
      };
    } catch (error) {
      trackError(new Error("Error fetching question"), {
        component: "CommunityQAService",
        action: "getQuestionById",
        metadata: { questionId, error },
      });
      // Erro != inexistente: null só quando a pergunta não existe.
      throw error;
    }
  }

  static async createQuestion(
    input: CreateQuestionInput,
  ): Promise<CommunityQuestion> {
    try {
      if (!input.location_id) {
        throw new Error("location_id é obrigatório para criar uma pergunta");
      }

      // Portão de escrita (onda 21): título/descrição/categoria julgados
      // pelos puros de qaWriteGate antes de qualquer ida ao banco.
      const title = assertValidQuestionTitle(input.titulo);
      const description = sanitizeQuestionDescription(input.description);
      const category = assertValidQuestionCategory(input.category);

      const { data, error } = await supabase
        .from("community_questions")
        .insert({
          title,
          description,
          category,
          location_id: input.location_id,
        })
        .select()
        .single<CommunityQuestionRow>();

      if (error) throw error;

      return {
        id: data.id,
        titulo: data.title,
        description: data.description,
        category: data.category,
        respostas_count: 0,
        resolved: false,
        created_at: data.created_at,
        autor_id: data.author_profile_id,
        location_id: data.location_id,
        autor: null,
      };
    } catch (error) {
      trackError(new Error("Error creating question"), {
        component: "CommunityQAService",
        action: "createQuestion",
        metadata: { input, error },
        severity: "high",
      });
      // Erro de escrita propaga (onda 307B): null mascarava a causa
      // (validação, RLS, rede) atrás de um genérico no consumidor.
      throw error;
    }
  }

  static async getQuestionsPage(
    filters: QuestionFilters = {},
  ): Promise<CommunityQuestionPage> {
    // Busca informada mas impesquisável ("%%%") falha fechado: o SSOT
    // devolve null e omitir o filtro listaria todas as perguntas como
    // se tivessem casado. Sem busca (ou só espaços): listagem normal.
    const searchFilter = buildSafeOrILikeFilter(
      ["title", "description"],
      filters.search,
    );
    if (filters.search?.trim() && !searchFilter) {
      return { items: [], nextCursor: null };
    }

    try {
      const boundedLimit = Math.min(Math.max(filters.limit ?? 20, 1), 50);
      let query = supabase
        .from("community_questions")
        .select("*, location:locations(id, name, type)")
        .eq("type", "question")
        .order("created_at", { ascending: false })
        .order("id", { ascending: false });

      if (filters.category && filters.category !== "todos") {
        query = query.eq("category", filters.category);
      }

      if (filters.location_ids && filters.location_ids.length > 0) {
        query = query.in("location_id", filters.location_ids);
      } else if (filters.location_id) {
        query = query.eq("location_id", filters.location_id);
      }

      if (searchFilter) query = query.or(searchFilter);

      if (filters.cursor) {
        // Cursor do cliente cru no .or() injetava cláusula; SSOT
        // tira vírgula/parênteses dos dois campos (onda 280).
        const cursorCreatedAt = sanitizeForILike(filters.cursor.createdAt);
        const cursorId = sanitizeForILike(filters.cursor.id);
        if (cursorCreatedAt && cursorId) {
          query = query.or(
            `created_at.lt.${cursorCreatedAt},and(created_at.eq.${cursorCreatedAt},id.lt.${cursorId})`,
          );
        }
      }

      query = query.limit(boundedLimit + 1);

      const { data, error } = await query;
      if (error) throw error;
      if (!data || data.length === 0) return { items: [], nextCursor: null };

      const hasNextPage = data.length > boundedLimit;
      const questions = (data as CommunityQuestionRow[]).slice(0, boundedLimit);
      const autorIds = [...new Set(questions.map((q) => q.author_profile_id))];
      const profiles = autorIds.length > 0
        ? await profileService.getProfilesSummary(autorIds as string[])
        : [];
      const profileMap = new Map(
        profiles.map((p) => [p.id, { id: p.id, name: p.displayName, avatar_url: p.avatarUrl }]),
      );

      const items = questions.map((question) => ({
        id: question.id,
        titulo: question.title || "",
        description: question.description || "",
        category: question.category || "geral",
        respostas_count: question.answers_count || 0,
        resolved: question.resolved || false,
        created_at: question.created_at,
        autor_id: question.author_profile_id,
        location_id: question.location_id,
        location: question.location || null,
        autor: profileMap.get(question.author_profile_id) || { id: "", name: "", avatar_url: "" },
      })) as CommunityQuestion[];

      const lastQuestion = items.at(-1);
      return {
        items,
        nextCursor: hasNextPage && lastQuestion
          ? { createdAt: lastQuestion.created_at, id: lastQuestion.id }
          : null,
      };
    } catch (error) {
      trackError(new Error("Error fetching questions"), {
        component: "CommunityQAService",
        action: "getQuestionsPage",
        severity: "medium",
        metadata: { filters, error },
      });
      throw error;
    }
  }

  // ── Respostas (question_answers — sem dependência de comments) ─────────────

  static async getAnswersByQuestionId(
    questionId: string,
    userId?: string,
  ): Promise<CommunityAnswerPage> {
    try {
      const { data, error } = await supabase
        .from("question_answers")
        .select("*")
        .eq("question_id", questionId)
        .order("created_at", { ascending: true })
        // Página+1: o item extra prova truncamento (onda 327B) — sem
        // ele, 150 respostas viravam "100 Respostas" em silêncio.
        .limit(QA_ANSWERS_PAGE_SIZE + 1)
        .returns<QuestionAnswerRow[]>();

      if (error) throw error;
      if (!data || data.length === 0) return { items: [], hasMore: false };
      const hasMore = data.length > QA_ANSWERS_PAGE_SIZE;
      const pageRows = hasMore ? data.slice(0, QA_ANSWERS_PAGE_SIZE) : data;

      const autorIds = [...new Set(pageRows.map((a) => a.author_profile_id))];
      const proIds = pageRows.filter((a) => a.professional_id).map((a) => a.professional_id);
      const bizIds = pageRows.filter((a) => a.business_id).map((a) => a.business_id);
      const answerIds = pageRows.map((a) => a.id);

      const [profiles, professionals, businesses, userLikes] = await Promise.all([
        autorIds.length > 0 ? profileService.getProfilesSummary(autorIds as string[]) : [],
        proIds.length > 0 ? ProfessionalService.getProfessionalsByIds(proIds) : [],
        bizIds.length > 0 ? BusinessService.getBusinessesByIds(bizIds) : [],
        userId && answerIds.length > 0
          ? supabase
              .from("question_answer_likes")
              .select("answer_id")
              .eq("user_id", userId)
              .in("answer_id", answerIds)
              .returns<QuestionAnswerLikeRow[]>()
              .then(({ data: likes, error: likesError }) => {
                // Erro != "não curtiu": sem a leitura, liked é desconhecido.
                if (likesError) throw likesError;
                return new Set((likes ?? []).map((l) => l.answer_id));
              })
          : Promise.resolve(new Set<string>()),
      ]);

      const profileMap = new Map<
        string,
        { id: string; name: string; avatar_url: string }
      >();
      profiles.forEach((p) => profileMap.set(p.id, { id: p.id, name: p.displayName, avatar_url: p.avatarUrl }));
      const proMap = new Map<string, MentionProfessional>();
      professionals.forEach((p) => {
        proMap.set(p.id, {
          id: p.id,
          name: p.displayName,
          category: p.category,
          service: "service" in p ? p.service : undefined,
          rating: p.rating,
        });
      });
      const bizMap = new Map<string, MentionBusiness>();
      businesses.forEach((b) => {
        bizMap.set(b.id, {
          id: b.id,
          name: b.name,
          category: b.category,
          slug: "slug" in b ? b.slug : undefined,
          neighborhood: "neighborhood" in b ? b.neighborhood : undefined,
        });
      });

      const items = pageRows.map((answer) => ({
        id: answer.id,
        question_id: answer.question_id,
        texto: answer.content,
        curtidas: answer.likes_count || 0,
        melhor_resposta: answer.is_best_answer || false,
        created_at: answer.created_at,
        autor_id: answer.author_profile_id,
        professional_id: answer.professional_id,
        business_id: answer.business_id,
        autor: profileMap.get(answer.author_profile_id) || { id: "", name: "", avatar_url: "" },
        professional: answer.professional_id ? proMap.get(answer.professional_id) || null : null,
        business: answer.business_id ? bizMap.get(answer.business_id) || null : null,
        liked: (userLikes as Set<string>).has(answer.id),
      })) as CommunityAnswer[];
      return { items, hasMore };
    } catch (error) {
      trackError(new Error("Error fetching answers"), {
        component: "CommunityQAService",
        action: "getAnswersByQuestionId",
        metadata: { questionId, userId, error },
        severity: "medium",
      });
      // Erro != zero respostas.
      throw error;
    }
  }

  static async createAnswer(
    input: CreateAnswerInput,
  ): Promise<CommunityAnswer> {
    try {
      // Portão de escrita (onda 21): pergunta presente e texto julgado
      // pelos puros de qaWriteGate antes de qualquer ida ao banco.
      const questionId = assertValidAnswerQuestionId(input.question_id);
      const content = assertValidAnswerContent(input.texto);

      const { data, error } = await supabase
        .from("question_answers")
        .insert({
          question_id: questionId,
          content,
          professional_id: input.professional_id || null,
          business_id: input.business_id || null,
        })
        .select()
        .single<QuestionAnswerRow>();

      if (error) throw error;

      return {
        id: data.id,
        question_id: data.question_id,
        texto: data.content,
        curtidas: 0,
        melhor_resposta: false,
        created_at: data.created_at,
        autor_id: data.author_profile_id,
        professional_id: data.professional_id,
        business_id: data.business_id,
        autor: null,
        professional: null,
        business: null,
        liked: false,
      };
    } catch (error) {
      trackError(new Error("Error creating answer"), {
        component: "CommunityQAService",
        action: "createAnswer",
        metadata: { input, error },
        severity: "high",
      });
      throw error;
    }
  }

  static async markBestAnswer(
    questionId: string,
    answerId: string,
  ): Promise<void> {
    try {
      const { error } = await supabase.rpc("mark_best_answer", {
        _question_id: questionId,
        _answer_id: answerId,
      });
      if (error) throw error;
    } catch (error) {
      trackError(new Error("Error marking best answer"), {
        component: "CommunityQAService",
        action: "markBestAnswer",
        metadata: { questionId, answerId, error },
        severity: "medium",
      });
      // Sem `false` silencioso (onda 307B): quem chama avisa o usuário.
      throw error;
    }
  }

  static async toggleAnswerLike(
    answerId: string,
  ): Promise<{ liked: boolean; newCount: number }> {
    try {
      const { data, error } = await supabase.rpc("toggle_question_answer_like", {
        p_answer_id: answerId,
      });
      if (error) throw error;
      const result = data as { liked?: unknown; new_count?: unknown } | null;
      if (
        !result
        || typeof result.liked !== "boolean"
        || typeof result.new_count !== "number"
      ) {
        throw new Error("Invalid answer-like response");
      }

      return {
        liked: result.liked,
        newCount: result.new_count,
      };
    } catch (error) {
      trackError(new Error("Error toggling answer like"), {
        component: "CommunityQAService",
        action: "toggleAnswerLike",
        metadata: { answerId, error },
        severity: "low",
      });
      throw error;
    }
  }

  // ── Menções ────────────────────────────────────────────────────────────────

  /**
   * Erro != vazio (onda 21): falha de uma fonte nao apaga a outra nem
   * vira "nenhuma mencao" silencioso — retorna o parcial com
   * `partialError: true` p/ a UI avisar; se as duas falham, rejeita.
   * (A busca de profissionais ainda achata o proprio erro em [] em
   * professional.queries — residual do dono professional/search.)
   */
  static async searchMentions(
    query: string,
  ): Promise<{ results: MentionResult[]; partialError: boolean }> {
    if (query.length < 2) return { results: [], partialError: false };
    const [professionalsResult, businessesResult] = await Promise.allSettled([
      ProfessionalService.searchProfessionals(query),
      BusinessService.searchBusinessesByName(query),
    ]);
    const failures = [professionalsResult, businessesResult].filter(
      (r): r is PromiseRejectedResult => r.status === "rejected",
    );
    for (const failure of failures) {
      trackError(new Error("Error searching mentions"), {
        component: "CommunityQAService",
        action: "searchMentions",
        metadata: { query, error: failure.reason },
      });
    }
    if (failures.length === 2) throw failures[0].reason;
    const typedProfessionals = (
      professionalsResult.status === "fulfilled" ? professionalsResult.value : []
    ) as MentionProfessional[];
    const typedBusinesses = (
      businessesResult.status === "fulfilled" ? businessesResult.value : []
    ) as MentionBusiness[];
    return {
      partialError: failures.length > 0,
      results: [
        ...typedProfessionals.map((p) => ({
          id: p.id, name: p.name, type: "professional" as const,
          category: p.category, service: p.service, rating: p.rating,
        })),
        ...typedBusinesses.map((b) => ({
          id: b.id, name: b.name, type: "business" as const,
          category: b.category, slug: b.slug, neighborhood: b.neighborhood,
        })),
      ],
    };
  }
}

