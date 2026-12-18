import { useQuery } from "@tanstack/react-query";
import {
  isTerritoryFilterReady,
  territoryFilterKey,
} from "@/core/location/hooks/useTerritoryFilter";
import type { TerritoryFilter } from "@/core/location/types";

import { profileService } from "@/core/profiles/services/ProfileService";
import { postService } from "@/core/posts/services";
import { useSessionContext } from "@/core/session";
import type { CommunityPostView } from "@/core/posts/views/CommunityPostView";
import { resolvePostCounts } from "@/shared/utils/postCounts";

interface CommunityPostRecord {
  id: string;
  author_profile_id: string;
  type: CommunityPostView["type"];
  content: string;
  images?: string[];
  tags?: string[];
  location_id?: string;
  location?: CommunityPostView["location"];
  created_at: string;
  likes_count: number;
  comments_count: number;
  confirmations_count?: number;
  is_edited?: boolean;
}

interface CommunityPostInteractions {
  isLiked: boolean;
  isSaved: boolean;
  hasConfirmed: boolean;
}

export function usePostById(
  postId: string | null,
  territoryFilter: TerritoryFilter,
) {
  const { activeProfile } = useSessionContext();
  // O detalhe carrega estado do viewer (is_liked/is_saved/confirmação e o
  // voto da enquete): o perfil ativo entra na chave e é a fonte das
  // interações. Sem isso, trocar de perfil ou deslogar com o detalhe aberto
  // (ou reabri-lo do cache) mostrava o estado do perfil anterior, e o
  // clique seguinte invertia a ação na tela. Resolver o perfil dentro do
  // queryFn (fonte não-reativa) também podia divergir da chave.
  const viewerProfileId = activeProfile?.id ?? null;
  const viewerUserId = activeProfile?.userId ?? null;

  return useQuery({
    queryKey: [
      "community-post",
      territoryFilterKey(territoryFilter),
      postId,
      viewerProfileId ?? "anon",
    ],
    queryFn: async (): Promise<CommunityPostView | null> => {
      if (!postId || !isTerritoryFilterReady(territoryFilter)) return null;

      const post = (await postService.getPublicPostById(
        postId,
        territoryFilter,
      )) as CommunityPostRecord | null;

      if (!post) return null;

      const authorProfiles = await profileService.getProfilesSummary([
        post.author_profile_id,
      ]);
      const authorProfile = authorProfiles[0];

      const interactions: CommunityPostInteractions = viewerUserId
        ? await postService.getPostUserInteractions(
            postId,
            viewerUserId,
            post.type,
          )
        : {
            isLiked: false,
            isSaved: false,
            hasConfirmed: false,
          };

      const pollData = await postService.getPollByPostId(post.id);
      const enrichedPoll: CommunityPostView["poll"] = pollData
        ? {
            id: pollData.id,
            question: pollData.question,
            options: pollData.options.map((option) => ({
              id: option.id,
              text: option.text,
              votes: option.votes,
            })),
            total_votes: pollData.total_votes,
            expires_at: pollData.expires_at,
            user_voted: pollData.user_voted,
            user_vote_option_id: pollData.user_vote_option_id,
            allow_multiple_choice: pollData.allow_multiple_choice,
            allow_comments: pollData.allow_comments,
          }
        : undefined;

      return {
        id: post.id,
        author_profile_id: post.author_profile_id,
        author_name: authorProfile?.displayName || "Usuario",
        author_avatar: authorProfile?.avatarUrl,
        type: post.type,
        content: post.content,
        images: post.images || [],
        tags: post.tags || [],
        location_id: post.location_id,
        location: post.location,
        created_at: post.created_at,
        ...resolvePostCounts(post),
        is_verified: authorProfile?.verified || false,
        is_liked: interactions.isLiked,
        is_saved: interactions.isSaved,
        has_user_confirmed: interactions.hasConfirmed,
        is_edited: post.is_edited || false,
        poll: enrichedPoll,
      };
    },
    enabled: Boolean(postId) && isTerritoryFilterReady(territoryFilter),
  });
}
