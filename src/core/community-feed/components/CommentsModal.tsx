import { ChevronLeft } from "lucide-react";
import "@/core/community-feed/styles/communityIdentity.css";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/shared/components/ui/dialog";

import { PostCommentsPanel } from "@/core/community-feed/components/comments/PostCommentsPanel";

interface CommentsModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  postId: string | null;
  postAuthorId?: string;
  postAuthorName?: string;
  currentUserId?: string;
  canComment?: boolean;
  commentBlockedMessage?: string;
}

export function CommentsModal({
  open,
  onOpenChange,
  postId,
  postAuthorId,
  postAuthorName,
  currentUserId,
  canComment = true,
  commentBlockedMessage,
}: CommentsModalProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="community-scope inset-0 flex h-[100dvh] max-w-none translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden border-0 bg-card p-0 text-card-foreground sm:inset-auto sm:left-1/2 sm:top-1/2 sm:h-auto sm:max-h-[86dvh] sm:max-w-[41.25rem] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-[1.25rem] max-sm:[&>button:last-of-type]:hidden">
        <DialogHeader className="flex shrink-0 flex-row items-center gap-1 space-y-0 border-b border-border px-1.5 py-1.5 text-left sm:px-5 sm:py-3.5">
          <DialogClose className="flex h-11 w-11 items-center justify-center rounded-full text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:hidden">
            <ChevronLeft className="h-6 w-6" aria-hidden="true" />
            <span className="sr-only">Voltar</span>
          </DialogClose>
          <DialogTitle className="text-lg font-medium text-foreground">
            Comentários
          </DialogTitle>
          <DialogDescription className="sr-only">
            {postAuthorName
              ? `Publicação de ${postAuthorName}`
              : "Converse com a comunidade"}
          </DialogDescription>
        </DialogHeader>

        {postId ? (
          <PostCommentsPanel
            postId={postId}
            postAuthorId={postAuthorId}
            currentUserId={currentUserId}
            canComment={canComment}
            commentBlockedMessage={commentBlockedMessage}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
