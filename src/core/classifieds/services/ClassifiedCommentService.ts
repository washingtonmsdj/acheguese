import { supabase } from "@/integrations/supabase";
import { logger } from "@/shared/utils/logger";
import {
  TrustIncidentService,
  type ClassifiedCommentIncidentReason,
} from "@/core/trust";

export interface ClassifiedComment {
  id: string;
  classified_id: string;
  author_profile_id: string;
  content: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  author: {
    id: string;
    name: string | null;
    avatar_url: string | null;
  } | null;
}

/**
 * Texto do comentario (onda 28): o content tem o contrato da
 * coluna desde a criacao da tabela em 20260506113000 — CHECK
 * inline `char_length(trim(content)) BETWEEN 2 AND 1000`, vigente
 * desde o nascimento (CHECK inline de CREATE TABLE nao tem ciclo
 * NOT VALID/VALIDATE pendente). O servico so fazia trim: texto de
 * 1 caractere, vazio apos o trim ou gigante passava pelo app e so
 * morria na CHECK, com o erro cru do banco (23514) vazando pro
 * autor. A tela limita o maximo no textarea, mas nao o minimo —
 * e o servico e o portao compartilhado de qualquer chamador.
 * Diferente das denuncias (ondas 25–27), aqui o texto e
 * obrigatorio (NOT NULL): ausencia NAO e legitima.
 * Nenhum numero novo: 2/1000 sao a CHECK da propria tabela.
 */
export const CLASSIFIED_COMMENT_TEXT_MIN_LENGTH = 2;
export const CLASSIFIED_COMMENT_TEXT_MAX_LENGTH = 1000;

export function assertValidClassifiedCommentText(
  value: string | null | undefined,
): void {
  if (typeof value !== "string") {
    throw new Error("O comentario e invalido.");
  }
  const trimmed = value.trim();
  if (
    trimmed.length < CLASSIFIED_COMMENT_TEXT_MIN_LENGTH ||
    trimmed.length > CLASSIFIED_COMMENT_TEXT_MAX_LENGTH
  ) {
    throw new Error(
      `O comentario precisa ter entre ${CLASSIFIED_COMMENT_TEXT_MIN_LENGTH} e ${CLASSIFIED_COMMENT_TEXT_MAX_LENGTH} caracteres.`,
    );
  }
}

export function sanitizeClassifiedCommentText(
  value: unknown,
): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (trimmed.length === 0) return null;
  return trimmed.slice(0, CLASSIFIED_COMMENT_TEXT_MAX_LENGTH);
}

function mapClassifiedComment(row: ClassifiedComment): ClassifiedComment | null {
  const content = sanitizeClassifiedCommentText(row.content);
  if (content === null) return null;
  return { ...row, content };
}

/**
 * Leitura exaustiva paginada (onda 294B): o select sem range era
 * truncado em silencio pelo teto do PostgREST (1000 linhas) — num
 * anuncio com mais de 1000 comentarios os mais novos sumiam e a
 * secao apresentava o subconjunto como total. Pagina com range ate
 * esgotar, mesmo padrao da listagem de classificados (onda 288B);
 * erro em qualquer pagina lanca (parcial nunca e total). Ordem
 * estavel entre paginas: created_at + id como desempate.
 */
const CLASSIFIED_COMMENTS_PAGE_SIZE = 1000;

class ClassifiedCommentService {
  async listByClassifiedId(classifiedId: string): Promise<ClassifiedComment[]> {
    const rows: ClassifiedComment[] = [];
    for (let from = 0; ; from += CLASSIFIED_COMMENTS_PAGE_SIZE) {
      const { data, error } = await supabase
        .from("classified_comments")
        .select(`
        id,
        classified_id,
        author_profile_id,
        content,
        created_at,
        updated_at,
        deleted_at,
        author:profiles!classified_comments_author_profile_id_fkey (
          id,
          name,
          avatar_url
        )
      `)
        .eq("classified_id", classifiedId)
        .is("deleted_at", null)
        .order("created_at", { ascending: true })
        .order("id", { ascending: true })
        .range(from, from + CLASSIFIED_COMMENTS_PAGE_SIZE - 1);

      if (error) {
        logger.error("[ClassifiedCommentService] listByClassifiedId failed", error);
        throw error;
      }

      const page = (data ?? []) as ClassifiedComment[];
      rows.push(...page);
      if (page.length < CLASSIFIED_COMMENTS_PAGE_SIZE) break;
    }

    // Leitura fail-closed (onda 28): o content volta saneado e
    // linha sem texto provado sai da superficie — nunca cast cru.
    return rows
      .map(mapClassifiedComment)
      .filter((row): row is ClassifiedComment => row !== null);
  }

  async create(input: {
    classifiedId: string;
    authorProfileId: string;
    content: string;
  }): Promise<ClassifiedComment> {
    // Portao de escrita (onda 28): julga antes de gravar — texto
    // fora de 2–1000 apos o trim recusa com mensagem em PT, nunca
    // o erro cru da CHECK (23514). A gravacao usa o texto saneado.
    assertValidClassifiedCommentText(input.content);
    const content = sanitizeClassifiedCommentText(input.content) as string;

    const { data, error } = await supabase
      .from("classified_comments")
      .insert({
        classified_id: input.classifiedId,
        author_profile_id: input.authorProfileId,
        content,
      })
      .select(`
        id,
        classified_id,
        author_profile_id,
        content,
        created_at,
        updated_at,
        deleted_at,
        author:profiles!classified_comments_author_profile_id_fkey (
          id,
          name,
          avatar_url
        )
      `)
      .single();

    if (error) {
      logger.error("[ClassifiedCommentService] create failed", error);
      throw error;
    }

    return mapClassifiedComment(data as ClassifiedComment) as ClassifiedComment;
  }

  async remove(commentId: string, authorProfileId: string): Promise<void> {
    const { data, error } = await supabase
      .from("classified_comments")
      .delete()
      .eq("id", commentId)
      .eq("author_profile_id", authorProfileId)
      .select("id");

    if (!error && !data?.length) {
      throw new Error("Comentário não encontrado ou sem permissão.");
    }
    if (error) {
      logger.error("[ClassifiedCommentService] remove failed", error);
      throw error;
    }
  }

  async reportComment(input: {
    classifiedId: string;
    commentId: string;
    reason: ClassifiedCommentIncidentReason;
    description?: string;
  }): Promise<{ created: boolean }> {
    const result = await TrustIncidentService.reportClassifiedComment(input);
    return { created: result.created };
  }
}

export const classifiedCommentService = new ClassifiedCommentService();
