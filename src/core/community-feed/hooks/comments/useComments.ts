import { useCallback, useState } from "react";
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

export function useComments(postId: string | null, _userId?: string) {
  const [comments, setComments] = useState<CommunityComment[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [nextCursor, setNextCursor] = useState<string | null>(null);

  const fetchComments = useCallback(async () => {
    if (!postId) return [];

    setLoading(true);
    try {
      const page = await CommentService.getCommentsByPost(postId);
      const formattedComments = page.comments.map(mapComment);
      setComments(formattedComments);
      setNextCursor(page.nextCursor);
      return formattedComments;
    } catch (error) {
      // Erro não é vazio: mantém o que já está na tela e avisa.
      logger.error("Error fetching comments:", error);
      toast.error("Erro ao carregar comentarios");
      return [];
    } finally {
      setLoading(false);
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
    setComments((current) =>
      parentId
        ? appendReply(current, parentId, comment)
        : [comment, ...current],
    );
  };

  const removeComment = (commentId: string) => {
    setComments((current) => removeFromTree(current, commentId));
  };

  return {
    comments,
    loading,
    loadingMore,
    hasMore: nextCursor !== null,
    fetchComments,
    loadMoreComments,
    addComment,
    removeComment,
    setComments,
  };
}
