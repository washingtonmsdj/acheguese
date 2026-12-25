import React from "react";
import { UnifiedPostCard } from "@/core/community-feed/components/UnifiedPostCard";
import { DirectMessageModal } from "@/core/community-feed/components/DirectMessageModal";
import { useUnifiedFeed } from "@/core/community-feed/hooks/useUnifiedFeed";
import { useMessageModal } from "@/core/community-feed/hooks/useMessageModal";
import type { UnifiedPost } from "@/shared/types/posts";
import type { TerritorialFeedChannel } from "@/core/community-feed/hooks/territorialFeedEngine";
import { COMMUNITY_FEED_COPY } from "@/core/community-feed/utils/communityCopy";
import { getPublicPostPreview } from "@/core/posts/utils/publicPostContent";

interface UnifiedFeedWithMessagesProps {
  posts?: UnifiedPost[];
  civicReports?: UnifiedPost[];
  communityPosts?: UnifiedPost[];
  feedPosts?: UnifiedPost[];
  currentUserId?: string;
  communityId?: string;
  sortCriteria?: "recent" | "popular" | "nearby" | "most_commented";
  filterType?:
    | "all"
    | "civic_report"
    | "discussao"
    | "alerta"
    | "recomendacao"
    | "enquete"
    | TerritorialFeedChannel;
  userLocation?: { neighborhood?: string; city?: string; location_id?: string };
  onLike?: (postId: string) => void;
  onComment?: (postId: string) => void;
  onShare?: (postId: string) => void;
  onSave?: (postId: string) => void;
  onReport?: (postId: string) => void;
  onUpvote?: (postId: string) => void;
  onConfirm?: (postId: string) => void;
  onPostClick?: (postId: string, post: UnifiedPost) => void;
  onDelete?: (postId: string) => void;
  onEdit?: (postId: string) => void;
  onTagClick?: (tag: string) => void;
  canSendMessage?: boolean;
  onBlockedSendMessage?: () => void;
}

type DirectMessagePostType =
  | "civic_report"
  | "discussao"
  | "alerta"
  | "recomendacao"
  | "enquete"
  | "pergunta"
  | "achados"
  | "favor"
  | "evento"
  | "desapego";

function toDirectMessagePostType(
  type: UnifiedPost["type"],
): DirectMessagePostType {
  const allowed: DirectMessagePostType[] = [
    "civic_report",
    "discussao",
    "alerta",
    "recomendacao",
    "enquete",
    "pergunta",
    "achados",
    "favor",
    "evento",
    "desapego",
  ];
  return allowed.includes(type as DirectMessagePostType)
    ? (type as DirectMessagePostType)
    : "recomendacao";
}

const UnifiedFeedWithMessages = React.forwardRef<
  HTMLDivElement,
  UnifiedFeedWithMessagesProps
>(
  (
    {
      posts = [],
      civicReports = [],
      communityPosts = [],
      feedPosts = [],
      currentUserId,
      communityId,
      sortCriteria = "recent",
      filterType = "all",
      userLocation,
      onLike,
      onComment,
      onShare,
      onSave,
      onReport,
      onUpvote,
      onConfirm,
      onPostClick,
      onDelete,
      onEdit,
      onTagClick,
      canSendMessage = true,
      onBlockedSendMessage,
    },
    ref,
  ) => {
    const { sortedPosts } = useUnifiedFeed({
      posts,
      civicReports,
      communityPosts,
      feedPosts,
      sortCriteria,
      filterType,
      userLocation,
    });

    const {
      isOpen,
      selectedPost,
      recipientProfile,
      conversationId,
      handleOpen,
      handleClose,
      handleSend,
      handleReport,
      openError,
      messages,
      loadOlderMessages,
      hasOlderMessages,
      isLoadingOlder,
    } = useMessageModal(currentUserId, communityId);

    const handleLike = (postId: string) => {
      const post = sortedPosts.find((p) => p.id === postId);
      if ((post?.type as string) === "civic_report") {
        onUpvote?.(postId);
      } else {
        onLike?.(postId);
      }
    };

    const handleSendMessage = (postId: string, recipientProfileId: string) => {
      if (!canSendMessage || !communityId) {
        onBlockedSendMessage?.();
        return;
      }

      handleOpen(postId, recipientProfileId, sortedPosts);
    };

    return (
      <>
        {openError ? (
          <p
            role="alert"
            className="mb-4 rounded-2xl bg-destructive/10 px-4 py-3 font-medium text-destructive"
          >
            {openError}
          </p>
        ) : null}
        <div>
          {sortedPosts.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border/60 bg-card px-4 py-10 text-center">
              <p className="text-base font-semibold text-foreground">
                {COMMUNITY_FEED_COPY.emptyStateTitle}
              </p>
              <p className="mt-1 text-sm text-muted-foreground">
                {COMMUNITY_FEED_COPY.emptyStateDescription}
              </p>
            </div>
          ) : (
            sortedPosts.map((post) => (
              <div
                key={`${post.type}-${post.id}`}
                // content-visibility recorta o que sai da caixa: a margem negativa deixa
                // a foto do post ir de borda a borda no celular.
                className="-mx-4 px-4 [contain-intrinsic-size:0_320px] [content-visibility:auto] sm:mx-0 sm:px-0"
                data-feed-post-id={post.id}
              >
                <UnifiedPostCard
                  post={post}
                  currentUserId={currentUserId}
                  onLike={handleLike}
                  onComment={onComment}
                  onShare={onShare}
                  onSave={onSave}
                  onReport={onReport}
                  onUpvote={onUpvote}
                  onConfirm={onConfirm}
                  onPostClick={onPostClick}
                  onSendMessage={handleSendMessage}
                  onDelete={onDelete}
                  onEdit={onEdit}
                  onTagClick={onTagClick}
                />
              </div>
            ))
          )}
        </div>

        {selectedPost && recipientProfile && conversationId && (
          <DirectMessageModal
            isOpen={isOpen}
            onClose={handleClose}
            conversationId={conversationId}
            postContext={{
              id: selectedPost.id,
              title: getPublicPostPreview(selectedPost.content, 53),
              imageUrl: selectedPost.images?.[0] || selectedPost.image_url,
              type: toDirectMessagePostType(selectedPost.type),
            }}
            recipientProfile={recipientProfile}
            currentProfileId={currentUserId || ""}
            initialMessages={messages}
            onSendMessage={handleSend}
            onReportConversation={handleReport}
            onLoadOlderMessages={loadOlderMessages}
            hasOlderMessages={hasOlderMessages}
            isLoadingOlderMessages={isLoadingOlder}
          />
        )}
      </>
    );
  },
);
UnifiedFeedWithMessages.displayName = "UnifiedFeedWithMessages";

export { UnifiedFeedWithMessages };
