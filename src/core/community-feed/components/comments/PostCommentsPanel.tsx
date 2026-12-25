import { useCallback, useEffect, useState, type ReactNode } from "react";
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
  /** O que vem antes dos comentários e rola junto com eles. */
  children?: ReactNode;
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
  children,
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

  const commentsCount = countComments(comments);
  const neighborsCount = countDistinctCommenters(comments);
  const errorBlock = error ? (
    <div className="flex flex-col items-center justify-center gap-3 py-8 text-center">
      <p className="font-medium text-foreground">
        Não foi possível carregar os comentários
      </p>
      <p className="text-sm text-muted-foreground">
        {comments.length > 0
          ? "Os comentários abaixo podem estar desatualizados."
          : "Verifique sua conexão e tente de novo."}
      </p>
      <button
        type="button"
        onClick={() => void refreshComments()}
        className="min-h-11 rounded-full border border-border px-5 font-semibold text-foreground"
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
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-6">
          {children}
          <section data-post-comments-panel="true" className="scroll-mt-2 pt-5">
            <h3 className="mb-4 text-lg font-medium text-foreground">
              {error && commentsCount === 0
                ? "Comentários"
                : loading && commentsCount === 0
                  ? "Carregando comentários…"
                  : `${commentsCount}${hasMore ? "+" : ""} ${commentsCount === 1 && !hasMore ? "comentário" : "comentários"}`}
              {!hasMore && neighborsCount > 1 ? (
                <span className="block text-sm font-normal text-muted-foreground">
                  de {neighborsCount} vizinhos
                </span>
              ) : null}
            </h3>
            {list}
            {hasMore ? (
              <button
                type="button"
                onClick={() => void handleLoadMore()}
                disabled={loadingMore}
                className="mt-3 min-h-11 w-full rounded-full border border-border px-4 font-medium text-foreground transition hover:bg-muted disabled:opacity-60"
              >
                {loadingMore ? "Carregando…" : "Carregar mais comentários"}
              </button>
            ) : null}
          </section>
        </div>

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
        title="Excluir comentário?"
        description="Esta ação remove o comentário e as respostas dele. Não dá para desfazer."
        confirmLabel="Excluir"
        cancelLabel="Cancelar"
        onConfirm={handleConfirmDelete}
      />

      <ReportReasonDialog
        open={Boolean(reportCommentId)}
        onOpenChange={(open) => {
          if (!open) setReportCommentId(null);
        }}
        contentLabel="comentário"
        reasonOptions={COMMUNITY_REPORT_REASON_OPTIONS}
        onSubmit={handleReport}
      />
    </>
  );
}
