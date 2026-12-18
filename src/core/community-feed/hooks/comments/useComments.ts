import { useCallback, useRef, useState, type SetStateAction } from "react";
import { toast } from "sonner";

import { CommentService } from "@/core/comments/services";
import type { CommentWithReplies } from "@/core/comments/types";
import { logger } from "@/shared/utils/logger";
import { sanitizePostCount } from "@/shared/utils/postCounts";

export interface CommunityComment {
  id: string;
  post_id: string;
  author_profile_id: string;
  author_name: string;
  author_avatar?: string;
  content: string;
  parent_id: string | null;
  created_at: string;
  likes_count: number;
  is_liked: boolean;
  replies: CommunityComment[];
}

function mapComment(raw: CommentWithReplies): CommunityComment {
  return {
    id: raw.id,
    post_id: raw.post_id,
    author_profile_id: raw.author_profile_id,
    author_name: raw.profile?.displayName || "Usuario",
    author_avatar: raw.profile?.avatarUrl ?? undefined,
    content: raw.content,
    parent_id: raw.parent_id ?? null,
    created_at: raw.created_at,
    likes_count: sanitizePostCount(raw.likes_count),
    is_liked: Boolean(raw.is_liked),
    replies: raw.replies.map(mapComment),
  };
}

function appendReply(
  comments: CommunityComment[],
  parentId: string,
  reply: CommunityComment,
): CommunityComment[] {
  return comments.map((comment) => {
    if (comment.id === parentId) {
      return { ...comment, replies: [...(comment.replies ?? []), reply] };
    }

    if (!comment.replies?.length) return comment;
    return {
      ...comment,
      replies: appendReply(comment.replies, parentId, reply),
    };
  });
}

function removeFromTree(
  comments: CommunityComment[],
  commentId: string,
): CommunityComment[] {
  return comments
    .filter((comment) => comment.id !== commentId)
    .map((comment) => ({
      ...comment,
      replies: removeFromTree(comment.replies, commentId),
    }));
}

interface CommentsState {
  postId: string | null;
  comments: CommunityComment[];
  error: boolean;
}

export function useComments(postId: string | null, _userId?: string) {
  // Comentários e erro pertencem a um post: ao trocar de post, o estado do
  // anterior nunca é exibido como se fosse do novo.
  const [state, setState] = useState<CommentsState>({
    postId: null,
    comments: [],
    error: false,
  });
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const requestSeqRef = useRef(0);

  const comments = state.postId === postId ? state.comments : [];
  const error = state.postId === postId && state.error;

  const setComments = useCallback(
    (action: SetStateAction<CommunityComment[]>) => {
      setState((current) => {
        const currentComments =
          current.postId === postId ? current.comments : [];
        return {
          postId,
          comments:
            typeof action === "function"
              ? action(currentComments)
              : action,
          error: current.postId === postId ? current.error : false,
        };
      });
    },
    [postId],
  );

  const fetchComments = useCallback(async () => {
    if (!postId) return [];

    const seq = ++requestSeqRef.current;
    setLoading(true);
    setState((current) =>
      current.postId === postId
        ? { ...current, error: false }
        : { postId, comments: [], error: false },
    );
    try {
      const page = await CommentService.getCommentsByPost(postId);
      // Resposta atrasada de outro post (ou de uma leitura superada) não
      // entra: quem manda é a leitura mais recente do post atual.
      if (seq !== requestSeqRef.current) return [];
      const formattedComments = page.comments.map(mapComment);
      setState({ postId, comments: formattedComments, error: false });
      setNextCursor(page.nextCursor);
      return formattedComments;
    } catch (fetchError) {
      if (seq !== requestSeqRef.current) return [];
      logger.error("Error fetching comments:", fetchError);
      toast.error("Erro ao carregar comentarios");
      // Erro ≠ vazio: o painel mostra falha + retry. Comentários já
      // carregados deste post ficam (com aviso), nunca viram "nenhum".
      setState((current) =>
        current.postId === postId
          ? { ...current, error: true }
          : { postId, comments: [], error: true },
      );
      return [];
    } finally {
      if (seq === requestSeqRef.current) setLoading(false);
    }
  }, [postId]);

  const loadMoreComments = useCallback(async () => {
    if (!postId || !nextCursor || loadingMore) return [];

    setLoadingMore(true);
    try {
      const page = await CommentService.getCommentsByPost(postId, {
        cursor: nextCursor,
      });
      const formattedComments = page.comments.map(mapComment);
      setComments((current) =>
        CommentService.mergeCommentPages(current, formattedComments),
      );
      setNextCursor(page.nextCursor);
      return formattedComments;
    } catch (error) {
      logger.error("Error loading more comments:", error);
      toast.error("Erro ao carregar mais comentarios");
      return [];
    } finally {
      setLoadingMore(false);
    }
  }, [postId, nextCursor, loadingMore]);

  const addComment = (comment: CommunityComment, parentId?: string) => {
    setComments((current) => {
      // A leitura do servidor é cronológica (created_at crescente): o
      // comentário recém-publicado é o mais novo e entra no fim da
      // conversa, igual às respostas. Prependê-lo punha o novo no topo
      // e ele saltava para o fim ao recarregar. Id já presente (ex.:
      // refresh concorrente) não duplica.
      const alreadyPresent = (list: CommunityComment[]): boolean =>
        list.some(
          (item) =>
            item.id === comment.id ||
            (item.replies?.length ? alreadyPresent(item.replies) : false),
        );
      if (alreadyPresent(current)) return current;
      return parentId
        ? appendReply(current, parentId, comment)
        : [...current, comment];
    });
  };

  const removeComment = (commentId: string) => {
    setComments((current) => removeFromTree(current, commentId));
  };

  return {
    comments,
    loading,
    loadingMore,
    hasMore: nextCursor !== null,
    error,
    fetchComments,
    loadMoreComments,
    addComment,
    removeComment,
    setComments,
  };
}
