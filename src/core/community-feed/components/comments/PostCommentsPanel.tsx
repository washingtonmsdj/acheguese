import { useCallback, useEffect, useState, type ReactNode } from "react";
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

export function PostCommentsPanel({
  postId,
  postAuthorId,
  currentUserId,
  canComment = true,
  commentBlockedMessage = "Confirme seu bairro pra responder por aqui.",
  children,
}: PostCommentsPanelProps) {
  const { user, activeProfile } = useSessionContext();
  const { comments, loading, fetchComments, addComment, removeComment } =
    useComments(postId, activeProfile?.id);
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

  const refreshComments = useCallback(async () => {
    const fetched = await fetchComments();
    visitComments(fetched, (comment) => {
      initializeComment(comment.id, comment.is_liked, comment.likes_count);
    });
  }, [fetchComments, initializeComment]);

  useEffect(() => {
    void refreshComments();
  }, [refreshComments]);

  const handleSubmitComment = async () => {
    if (!canComment) {
      toast.info(commentBlockedMessage);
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
  const list = (
    <CommentsList
      comments={comments}
      loading={loading}
      currentUserId={currentUserId ?? activeProfile?.id}
      postAuthorId={postAuthorId}
      getCommentState={getCommentState}
      isProcessing={isProcessing}
      onLike={handleLike}
      onReply={(id, name) => {
        if (!canComment) {
          toast.info(commentBlockedMessage);
          return;
        }
        setReplyTo({ id, name });
      }}
      onDelete={setDeleteCommentId}
      onReport={setReportCommentId}
    />
  );

  return (
    <>
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-6">
          {children}
          <section data-post-comments-panel="true" className="scroll-mt-2 pt-5">
            <h3 className="mb-4 text-lg font-medium text-foreground">
              {commentsCount === 1
                ? "1 comentário"
                : `${commentsCount} comentários`}
            </h3>
            {list}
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
          canComment={canComment}
          blockedMessage={commentBlockedMessage}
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
