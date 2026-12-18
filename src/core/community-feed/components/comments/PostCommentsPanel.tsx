import { useCallback, useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Send } from "lucide-react";
import { toast } from "sonner";

import { useCommentActions } from "@/core/community-feed/hooks/comments/useCommentActions";
import { useCommentInteractions } from "@/core/community-feed/hooks/comments/useCommentInteractions";
import {
  useComments,
  type CommunityComment,
} from "@/core/community-feed/hooks/comments/useComments";
import { useModeration } from "@/core/community-feed/hooks/useModeration";
import { useSessionContext } from "@/core/session";
import {
  COMMUNITY_REPORT_REASON_OPTIONS,
  ReportReasonDialog,
  type CommunityReportReason,
} from "@/core/moderation";
import { ConfirmActionDialog } from "@/shared/components/ConfirmActionDialog";
import { ScrollArea } from "@/shared/components/ui/scroll-area";

import { postService } from "@/core/posts/services";
import { pollCommentsAllowed } from "@/shared/utils/pollMath";

import { CommentsList } from "./CommentsList";
import { CommentsModalComposer } from "./CommentsModalComposer";

interface PostCommentsPanelProps {
  postId: string;
  postAuthorId?: string;
  currentUserId?: string;
  canComment?: boolean;
  commentBlockedMessage?: string;
  scrollable?: boolean;
}

function visitComments(
  comments: CommunityComment[],
  callback: (comment: CommunityComment) => void,
) {
  comments.forEach((comment) => {
    callback(comment);
    if (comment.replies?.length) visitComments(comment.replies, callback);
  });
}

function countComments(comments: CommunityComment[]): number {
  let count = 0;
  visitComments(comments, () => {
    count += 1;
  });
  return count;
}

/**
 * Vizinhos que comentaram = autores distintos, não comentários: quem
 * comenta três vezes (incluindo respostas) continua sendo um vizinho.
 * Autor sem id não vira vizinho inventado.
 */
function countDistinctCommenters(comments: CommunityComment[]): number {
  const authors = new Set<string>();
  visitComments(comments, (comment) => {
    const authorProfileId = comment.author_profile_id?.trim();
    if (authorProfileId) authors.add(authorProfileId);
  });
  return authors.size;
}

export function PostCommentsPanel({
  postId,
  postAuthorId,
  currentUserId,
  canComment = true,
  commentBlockedMessage = "Confirme seu bairro pra responder por aqui.",
  scrollable = false,
}: PostCommentsPanelProps) {
  const { user, activeProfile } = useSessionContext();
  // Toggle allow_comments da enquete com efeito real em toda superfície de
  // comentários (feed e detalhe passam por este painel): só bloqueia quando
  // o servidor confirma allow_comments=false; post comum (sem enquete) e
  // erro de leitura não fecham a conversa. Enforcement no servidor é
  // bloqueio de migration à parte.
  const pollGateQuery = useQuery({
    queryKey: ["post-poll-comments-gate", postId],
    queryFn: () => postService.getPollByPostId(postId),
    staleTime: 60_000,
    retry: false,
  });
  const pollAllowsComments = pollCommentsAllowed(pollGateQuery.data);
  const effectiveCanComment = canComment && pollAllowsComments;
  const effectiveBlockedMessage = pollAllowsComments
    ? commentBlockedMessage
    : "Comentários desativados pelo autor desta enquete.";
  const {
    comments,
    loading,
    error,
    loadingMore,
    hasMore,
    fetchComments,
    loadMoreComments,
    addComment,
    removeComment,
  } = useComments(postId, activeProfile?.id);
  const { handleLike, getCommentState, initializeComment, isProcessing } =
    useCommentInteractions(postId);
  const { submitting, submitComment, deleteComment } = useCommentActions(
    postId,
    undefined,
    activeProfile?.name || undefined,
    activeProfile?.avatarUrl || undefined,
  );
  const { reportCommentAsync } = useModeration();
  const [newComment, setNewComment] = useState("");
  const [replyTo, setReplyTo] = useState<{ id: string; name: string } | null>(
    null,
  );
  const [deleteCommentId, setDeleteCommentId] = useState<string | null>(null);
  const [reportCommentId, setReportCommentId] = useState<string | null>(null);

  // O painel é reutilizado ao trocar de post (modal/detalhe sem remontar):
  // texto, alvo de resposta e diálogos pertencem ao post anterior. Sem este
  // reset, responder no post B enviava parent_id de comentário do post A e
  // excluir/denunciar confirmava sobre comentário que nem está na tela.
  const [composerPostId, setComposerPostId] = useState(postId);
  if (composerPostId !== postId) {
    setComposerPostId(postId);
    setNewComment("");
    setReplyTo(null);
    setDeleteCommentId(null);
    setReportCommentId(null);
  }

  const refreshComments = useCallback(async () => {
    const fetched = await fetchComments();
    visitComments(fetched, (comment) => {
      initializeComment(comment.id, comment.is_liked, comment.likes_count);
    });
  }, [fetchComments, initializeComment]);

  useEffect(() => {
    void refreshComments();
  }, [refreshComments]);

  const handleLoadMore = async () => {
    const fetched = await loadMoreComments();
    visitComments(fetched, (comment) => {
      initializeComment(comment.id, comment.is_liked, comment.likes_count);
    });
  };

  const handleSubmitComment = async () => {
    if (!effectiveCanComment) {
      toast.info(effectiveBlockedMessage);
      return;
    }

    const comment = await submitComment(newComment, replyTo?.id);
    if (!comment) return;

    addComment(comment, replyTo?.id);
    initializeComment(comment.id, false, 0);
    setNewComment("");
    setReplyTo(null);
  };

  const handleConfirmDelete = async () => {
    if (!deleteCommentId) return;
    const deleted = await deleteComment(deleteCommentId);
    if (!deleted) return;
    removeComment(deleteCommentId);
    setDeleteCommentId(null);
  };

  const handleReport = async (
    reason: CommunityReportReason,
    details?: string,
  ) => {
    if (!reportCommentId) return;
    await reportCommentAsync({
      commentId: reportCommentId,
      postId,
      reason,
      description: details,
    });
    setReportCommentId(null);
  };

  const errorBlock = error ? (
    <div className="flex flex-col items-center justify-center gap-3 py-8 text-center">
      <p className="text-sm font-medium text-white">
        Não foi possível carregar os comentários
      </p>
      <p className="text-xs text-white/60">
        {comments.length > 0
          ? "Os comentários abaixo podem estar desatualizados."
          : "Verifique sua conexão e tente de novo."}
      </p>
      <button
        type="button"
        onClick={() => void refreshComments()}
        className="rounded-lg border border-white/20 px-4 py-2 text-xs font-bold text-white"
      >
        Tentar novamente
      </button>
    </div>
  ) : null;

  const list = error && comments.length === 0 ? (
    errorBlock
  ) : (
    <>
      {errorBlock}
      <CommentsList
      comments={comments}
      loading={loading}
      currentUserId={currentUserId ?? activeProfile?.id}
      postAuthorId={postAuthorId}
      getCommentState={getCommentState}
      isProcessing={isProcessing}
      onLike={handleLike}
      onReply={(id, name) => {
        if (!effectiveCanComment) {
          toast.info(effectiveBlockedMessage);
          return;
        }
        setReplyTo({ id, name });
      }}
        onDelete={setDeleteCommentId}
        onReport={setReportCommentId}
      />
    </>
  );

  return (
    <>
      <div className="flex min-h-0 flex-col" data-post-comments-panel="true">
        <div className="border-b border-white/10 px-4 py-3">
          <h3 className="text-sm font-semibold text-white">
            Conversa no post
          </h3>
          <p className="mt-0.5 text-xs text-white/60">
            {(() => {
              const total = countComments(comments);
              if (error && total === 0)
                return "Comentários indisponíveis no momento";
              if (loading && total === 0) return "Carregando comentários…";
              if (total === 0)
                return "Ainda ninguém comentou · seja o primeiro";
              if (hasMore) return `Mostrando ${total} comentários · há mais`;
              const neighbors = countDistinctCommenters(comments);
              if (neighbors === 0)
                return total === 1
                  ? "1 comentário"
                  : `${total} comentários`;
              if (neighbors === 1) return "1 vizinho comentou";
              return `${neighbors} vizinhos comentaram`;
            })()}
          </p>
        </div>

        {scrollable ? (
          <ScrollArea className="min-h-0 flex-1 px-4 py-4">{list}</ScrollArea>
        ) : (
          <div className="px-1 py-4">{list}</div>
        )}

        {hasMore ? (
          <div className="border-t border-white/10 px-4 py-3">
            <button
              type="button"
              onClick={() => void handleLoadMore()}
              disabled={loadingMore}
              className="w-full rounded-lg border border-white/15 px-4 py-2 text-sm font-medium text-white transition hover:bg-white/10 disabled:opacity-60"
            >
              {loadingMore ? "Carregando…" : "Carregar mais comentários"}
            </button>
          </div>
        ) : null}

        <CommentsModalComposer
          value={newComment}
          onChange={setNewComment}
          onSubmit={handleSubmitComment}
          replyTo={replyTo}
          onCancelReply={() => setReplyTo(null)}
          submitting={submitting}
          userAvatar={activeProfile?.avatarUrl}
          userName={activeProfile?.name}
          isLoggedIn={Boolean(user)}
          canComment={effectiveCanComment}
          blockedMessage={effectiveBlockedMessage}
        />
      </div>

      <ConfirmActionDialog
        open={Boolean(deleteCommentId)}
        onOpenChange={(open) => {
          if (!open) setDeleteCommentId(null);
        }}
        title="Excluir comentario?"
        description="Esta acao remove o comentario e as respostas vinculadas. Nao e possivel desfazer."
        confirmLabel="Excluir"
        cancelLabel="Cancelar"
        onConfirm={handleConfirmDelete}
      />

      <ReportReasonDialog
        open={Boolean(reportCommentId)}
        onOpenChange={(open) => {
          if (!open) setReportCommentId(null);
        }}
        contentLabel="comentario"
        reasonOptions={COMMUNITY_REPORT_REASON_OPTIONS}
        onSubmit={handleReport}
      />
    </>
  );
}
