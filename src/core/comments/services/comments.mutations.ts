/**
 * Comment mutations — SSOT canônico
 *
 * Responsabilidade: Operações de escrita (criar, atualizar, deletar)
 */

import { supabase } from "@/integrations/supabase";
import { profileService } from "@/core/profiles/services/ProfileService";
import { trackError } from "@/shared/utils/errorTracking";
import { CommentError } from "../types";
import type { Comment, CreateCommentData, UpdateCommentData } from "../types";

export { CommentError };
import { getFriendlyErrorMessage } from "@/shared/utils/friendlyError";

const TABLE = "comments";
const LIKES_TABLE = "comment_likes";

interface QueryError {
  message?: string | null;
  code?: string | null;
}

interface QueryResult<T> {
  data: T | null;
  error: QueryError | null;
}

interface QueryBuilder<TRow> extends PromiseLike<QueryResult<TRow[]>> {
  select: (columns?: string) => QueryBuilder<TRow>;
  insert: (values: unknown | unknown[]) => QueryBuilder<TRow>;
  update: (values: unknown) => QueryBuilder<TRow>;
  delete: () => QueryBuilder<TRow>;
  eq: (column: string, value: unknown) => QueryBuilder<TRow>;
  single: () => Promise<QueryResult<TRow>>;
}

interface CommentsDbClient {
  from: <TRow = never>(table: string) => QueryBuilder<TRow>;
}

const commentsDb = supabase as unknown as CommentsDbClient;

/**
 * Cria um novo comentário
 */
export async function createComment(
  commentData: CreateCommentData & {
    post_id: string;
  },
): Promise<Comment> {
  try {
    const activeProfile = await profileService.getRequiredActiveProfile();
    // ✅ FUNDAÇÃO 3: Validar dados de entrada
    const { CreateCommentSchema } =
      await import("@/shared/validation/schemas/comment.schema");
    const validatedData = CreateCommentSchema.parse({
      post_id: commentData.post_id,
      content: commentData.content,
      parent_comment_id: commentData.parent_id,
    });

    const { data, error } = await commentsDb
      .from(TABLE)
      .insert([
        {
          post_id: validatedData.post_id,
          content: validatedData.content,
          parent_id: validatedData.parent_comment_id,
          author_profile_id: activeProfile.id,
        },
      ])
      .select()
      .single();

    if (error) throw error;
    if (!data) {
      throw new CommentError(
        "Comentário não confirmado pelo servidor",
        "COMMENT_CREATE_UNCONFIRMED",
      );
    }
    return data;
  } catch (error) {
    if (error instanceof CommentError) throw error;
    // ✅ FUNDAÇÃO 3: Tratar erros de validação
    const { handleValidationError } = await import("@/shared/validation");
    const validationMessage = handleValidationError(error);
    if (validationMessage !== "Erro de validação desconhecido") {
      throw new CommentError(validationMessage, "VALIDATION_ERROR", 400);
    }

    trackError(error as Error, {
      component: "comments.mutations",
      action: "createComment",
      metadata: { postId: commentData.post_id },
    });
    // Erro do servidor (RLS/rate-limit/rede) propaga: devolver null fazia
    // consumidor que ignora o retorno (commentOnPost) afirmar sucesso e
    // perdia o motivo da recusa no toast genérico do feed.
    throw error;
  }
}

/**
 * Atualiza um comentário
 */
export async function updateComment(
  commentId: string,
  updates: UpdateCommentData,
): Promise<Comment> {
  try {
    // ✅ FUNDAÇÃO 3: Validar dados de entrada
    const { UpdateCommentSchema } =
      await import("@/shared/validation/schemas/comment.schema");
    const validatedData = UpdateCommentSchema.parse({
      content: updates.content,
    });

    const { data, error } = await commentsDb
      .from(TABLE)
      .update({ content: validatedData.content })
      .eq("id", commentId)
      .select()
      .single();

    if (error) throw error;
    if (!data) {
      throw new CommentError(
        "Atualização do comentário não confirmada pelo servidor",
        "COMMENT_UPDATE_UNCONFIRMED",
      );
    }
    return data;
  } catch (error) {
    if (error instanceof CommentError) throw error;
    // ✅ FUNDAÇÃO 3: Tratar erros de validação
    const { handleValidationError } = await import("@/shared/validation");
    const validationMessage = handleValidationError(error);
    if (validationMessage !== "Erro de validação desconhecido") {
      throw new CommentError(validationMessage, "VALIDATION_ERROR", 400);
    }

    trackError(error as Error, {
      component: "comments.mutations",
      action: "updateComment",
      metadata: { commentId },
    });
    // Idem createComment: falha propaga, nunca vira null silencioso.
    throw error;
  }
}

/**
 * Deleta um comentário
 */
export async function deleteComment(commentId: string): Promise<boolean> {
  try {
    const { data, error } = await commentsDb
      .from(TABLE)
      .delete()
      .eq("id", commentId)
      .select("id");

    if (error) throw error;
    // 0 linhas = nada excluído (inexistente/sem permissão): false honesto.
    if (!data?.length) return false;
    return true;
  } catch (error) {
    trackError(error as Error, {
      component: "comments.mutations",
      action: "deleteComment",
      metadata: { commentId },
    });
    // Falha do servidor não é o mesmo que "não excluído": propaga.
    throw error;
  }
}

/**
 * Curte um comentário
 * ✅ LOTE 7 - Boundary canônico para comment_likes
 */
export async function likeComment(
  commentId: string,
): Promise<{ success: boolean; error?: string }> {
  try {
    const activeProfile = await profileService.getRequiredActiveProfile();
    const { error } = await commentsDb
      .from(LIKES_TABLE)
      .insert({ comment_id: commentId, liker_profile_id: activeProfile.id });

    if (error) {
      // Ignorar duplicata (já curtiu)
      if (error.code === "23505") return { success: true };
      throw error;
    }
    return { success: true };
  } catch (error: unknown) {
    trackError(error as Error, {
      component: "comments.mutations",
      action: "likeComment",
      metadata: { commentId },
    });
    return { success: false, error: getFriendlyErrorMessage(error) };
  }
}

/**
 * Remove curtida de um comentário
 * ✅ LOTE 7 - Boundary canônico para comment_likes
 */
export async function unlikeComment(
  commentId: string,
): Promise<{ success: boolean; error?: string }> {
  try {
    const activeProfile = await profileService.getRequiredActiveProfile();
    // 0 linhas aqui é sucesso idempotente (já não curtia) — sem confirmação de propósito.
    const { error } = await commentsDb
      .from(LIKES_TABLE)
      .delete()
      .eq("comment_id", commentId)
      .eq("liker_profile_id", activeProfile.id);

    if (error) throw error;
    return { success: true };
  } catch (error: unknown) {
    trackError(error as Error, {
      component: "comments.mutations",
      action: "unlikeComment",
      metadata: { commentId },
    });
    return { success: false, error: getFriendlyErrorMessage(error) };
  }
}
