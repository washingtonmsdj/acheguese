import { useCallback, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useSessionContext } from "@/core/session";
import { toast } from "sonner";
import { logger } from "@/shared/utils/logger";
import { CommentService } from "@/core/comments/services"; // ✅ GATE 4A FASE 2
/**
 * Hook profissional para gerenciar interações com comentários
 *
 * Features:
 * - Curtir/Descurtir comentários
 * - Otimistic updates para UX instantânea
 * - Rollback automático em caso de erro
 * - Invalidação de cache
 * - Tratamento robusto de erros
 */

interface CommentInteractionState {
  [commentId: string]: {
    isLiked: boolean;
    likesCount: number;
  };
}

const DEFAULT_COMMENT_STATE = { isLiked: false, likesCount: 0 };

function getCommentStateById(
  source: CommentInteractionState,
  commentId: string,
): { isLiked: boolean; likesCount: number } {
  for (const [key, value] of Object.entries(source)) {
    if (key === commentId) {
      return value;
    }
  }
  return DEFAULT_COMMENT_STATE;
}

function setCommentStateById(
  source: CommentInteractionState,
  commentId: string,
  value: { isLiked: boolean; likesCount: number },
): CommentInteractionState {
  let found = false;
  const entries = Object.entries(source).map(([key, currentValue]) => {
    if (key === commentId) {
      found = true;
      return [key, value] as const;
    }
    return [key, currentValue] as const;
  });

  if (!found) {
    entries.push([commentId, value] as const);
  }
  return Object.fromEntries(entries);
}

function setProcessingById(
  source: Record<string, boolean>,
  commentId: string,
  value: boolean,
): Record<string, boolean> {
  let found = false;
  const entries = Object.entries(source).map(([key, currentValue]) => {
    if (key === commentId) {
      found = true;
      return [key, value] as const;
    }
    return [key, currentValue] as const;
  });

  if (!found) {
    entries.push([commentId, value] as const);
  }
  return Object.fromEntries(entries);
}

export function useCommentInteractions(postId: string) {
  const { user, activeProfile } = useSessionContext();
  const queryClient = useQueryClient();
  const [state, setState] = useState<CommentInteractionState>({});
  const [isProcessing, setIsProcessing] = useState<{ [key: string]: boolean }>(
    {},
  );
  // Trava síncrona por comentário: o estado `isProcessing` só reflete no
  // próximo render, então duplo clique no mesmo tick passava pela guarda.
  const processingRef = useRef<Set<string>>(new Set());

  /**
   * Inicializar state de um comentário a partir de uma leitura.
   * Leitura que resolve durante uma curtida em voo traz o estado anterior
   * ao clique e não pode desfazer o update otimista já exibido.
   */
  const initializeComment = useCallback((
    commentId: string,
    isLiked: boolean,
    likesCount: number,
  ) => {
    if (processingRef.current.has(commentId)) return;
    setState((prev) => ({
      ...prev,
      [commentId]: { isLiked, likesCount: Math.max(0, likesCount) },
    }));
  }, []);

  /**
   * Curtir/Descurtir comentário
   */
  const handleLike = async (commentId: string) => {
    if (processingRef.current.has(commentId) || !user || !activeProfile) {
      if (!user) {
        toast.error("Faça login para curtir comentários");
      }
      return;
    }
    processingRef.current.add(commentId);

    // Otimistic update
    const previousState = getCommentStateById(state, commentId);
    const newIsLiked = !previousState.isLiked;
    const newLikesCount = newIsLiked
      ? previousState.likesCount + 1
      : Math.max(0, previousState.likesCount - 1);

    setState((prev) =>
      setCommentStateById(prev, commentId, {
        isLiked: newIsLiked,
        likesCount: newLikesCount,
      }),
    );

    setIsProcessing((prev) => setProcessingById(prev, commentId, true));

    try {
      // CommentService owns comment reactions.
      if (newIsLiked) {
        const result = await CommentService.likeComment(commentId);
        if (!result.success) {
          throw new Error(result.error || "Erro ao curtir comentário");
        }
      } else {
        const result = await CommentService.unlikeComment(commentId);
        if (!result.success) {
          throw new Error(result.error || "Erro ao descurtir comentário");
        }
      }

      // Invalidate cache
      queryClient.invalidateQueries({ queryKey: ["comments", postId] });
    } catch (error) {
      // Rollback em caso de erro
      setState((prev) => setCommentStateById(prev, commentId, previousState));

      logger.error("Error curtir comentário:", error);
      toast.error("Não foi possível curtir o comentário. Tente novamente.");
    } finally {
      processingRef.current.delete(commentId);
      setIsProcessing((prev) => setProcessingById(prev, commentId, false));
    }
  };

  /**
   * Obter state de um comentário
   */
  const getCommentState = (commentId: string) => {
    return getCommentStateById(state, commentId);
  };

  return {
    state,
    isProcessing,
    initializeComment,
    handleLike,
    getCommentState,
  };
}
