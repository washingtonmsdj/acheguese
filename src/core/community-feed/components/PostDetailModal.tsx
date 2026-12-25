import { ChevronLeft } from "lucide-react";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/shared/components/ui/dialog";
import "@/core/community-feed/styles/communityIdentity.css";
import type { Poll } from "@/shared/types/poll";

import { usePostInteractions } from "@/core/posts/hooks/usePostInteractions";
import { PollCard } from "@/core/community-feed/components/PollCard";
import {
  PostBadge,
  type PostType,
} from "@/core/community-feed/components/PostBadge";
import { PostContent } from "@/core/community-feed/components/UnifiedPostCard/PostContent";
import { PostActions } from "@/core/community-feed/components/UnifiedPostCard/PostActions";
import {
  PostBadges,
  PostSeal,
} from "@/core/community-feed/components/UnifiedPostCard/PostBadges";
import { PostHeader } from "@/core/community-feed/components/UnifiedPostCard/PostHeader";
import { PostTags } from "@/core/community-feed/components/PostTags";
import { PostCommentsPanel } from "@/core/community-feed/components/comments/PostCommentsPanel";
import { scrollBehavior } from "@/shared/components/motion/reducedMotion";

import {
  formatPostAge,
  getPostTypeTag,
} from "@/core/community-feed/utils/postPresentation";
import type { PostType as PostActionType } from "@/shared/constants/postTypeConfig";
import { getInitials } from "@/shared/utils/formatters";

interface PostDetailModalProps {
  isOpen: boolean;
  onClose: () => void;
  post: {
    id: string;
    author_profile_id: string;
    author_name: string;
    author_avatar?: string;
    type: PostType;
    content: string;
    images?: string[];
    poll?: Poll;
    tags: string[];
    city: string;
    neighborhood: string;
    rua: string;
    created_at: string;
    likes_count: number;
    comments_count: number;
    is_liked?: boolean;
    is_saved?: boolean;
    is_verified?: boolean;
  };
  onLike: (postId: string) => void;
  onSave: (postId: string) => void;
  onShare: (postId: string) => void;
  onReport: (postId: string) => void;
  onTagClick?: (tag: string) => void;
  canComment?: boolean;
  commentBlockedMessage?: string;
}

export function PostDetailModal({
  isOpen,
  onClose,
  post,
  onLike,
  onSave,
  onShare,
  onReport,
  onTagClick,
  canComment = true,
  commentBlockedMessage = "Confirme seu bairro pra responder por aqui.",
}: PostDetailModalProps) {
  const { state, isProcessing } = usePostInteractions(post.id, {
    isLiked: post.is_liked || false,
    isSaved: post.is_saved || false,
    likesCount: post.likes_count,
  });

  const typeTag = getPostTypeTag(post.type);

  const focusComments = () => {
    document
      .querySelector("[data-post-comments-panel='true']")
      ?.scrollIntoView({ behavior: scrollBehavior(), block: "start" });
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent
        data-subject={typeTag ? post.type : undefined}
        className="community-scope community-subject inset-0 flex h-[100dvh] max-w-none translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden border-0 bg-card p-0 text-card-foreground sm:inset-auto sm:left-1/2 sm:top-1/2 sm:h-auto sm:max-h-[86dvh] sm:max-w-[41.25rem] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-[1.25rem] max-sm:[&>button:last-of-type]:hidden"
      >
        <DialogHeader className="flex shrink-0 flex-row items-center gap-1 space-y-0 bg-accent px-1.5 py-1.5 text-left sm:px-5 sm:py-3.5">
          <DialogClose className="flex h-11 w-11 items-center justify-center rounded-full text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:hidden">
            <ChevronLeft className="h-6 w-6" aria-hidden="true" />
            <span className="sr-only">Voltar</span>
          </DialogClose>
          <DialogTitle className="text-lg font-medium text-foreground">
            {typeTag ?? "Publicação"}
          </DialogTitle>
          <DialogDescription className="sr-only">
            Publicação completa e conversa dos vizinhos.
          </DialogDescription>
        </DialogHeader>

        <PostCommentsPanel
          postId={post.id}
          postAuthorId={post.author_profile_id}
          canComment={canComment}
          commentBlockedMessage={commentBlockedMessage}
        >
          <div className="pt-3.5">
            <PostHeader
              authorProfileId={post.author_profile_id}
              authorName={post.author_name}
              authorAvatar={post.author_avatar}
              authorInitials={getInitials(post.author_name)}
              location={post.neighborhood || post.city}
              relativeTime={formatPostAge(post.created_at)}
              createdAt={post.created_at}
              isOwnPost={false}
              typeTag={typeTag ? <PostBadges postType={post.type} /> : null}
              seal={<PostSeal postType={post.type} />}
              onReport={() => onReport(post.id)}
            />

            <div className="mt-1.5 space-y-3">
              <PostContent content={post.content} images={post.images} />

              {post.poll && post.type === "enquete" ? (
                <PollCard pollId={post.poll.id} poll={post.poll} />
              ) : null}

              {post.tags.length > 0 ? (
                <PostTags tags={post.tags} onTagClick={onTagClick} />
              ) : null}
            </div>

            <PostActions
              postType={post.type as PostActionType}
              isLiked={state.isLiked}
              isSaved={state.isSaved}
              isProcessing={isProcessing}
              likesCount={state.likesCount}
              upvotesCount={state.likesCount}
              commentsCount={post.comments_count}
              onLike={() => onLike(post.id)}
              onUpvote={() => onLike(post.id)}
              onComment={focusComments}
              onSave={() => onSave(post.id)}
              onShare={() => onShare(post.id)}
            />
          </div>
        </PostCommentsPanel>
      </DialogContent>
    </Dialog>
  );
}
