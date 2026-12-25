/**
 * Ações de post para o usuário/perfil ativos da sessão.
 *
 * Mutations de domínio são delegadas aos owners de Posts/Engagement; este hook
 * coordena estado de sessão, cache e feedback de UI.
 */

import { useRef } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useSessionContext } from "@/core/session";
import { PostsFacade, postService } from "@/core/posts/services";
import { toast } from "sonner";
import { logger } from "@/shared/utils/logger";
import { PostEngagementService } from "@/core/engagement/services/PostEngagementService";
import { communityFeedQueryKeys } from "@/core/feed";
import { nextLikeCount } from "@/shared/utils/postCounts";
interface FeedLikeablePost {
  id?: string;
  is_liked?: boolean;
  likes_count?: number;
}

interface FeedItemWithEmbeddedPost {
  type?: string;
  data?: FeedLikeablePost;
  id?: string;
}

type FeedItem = FeedItemWithEmbeddedPost | FeedLikeablePost;

interface CommunityFeedPage {
  feed?: FeedItem[];
  posts?: FeedItem[];
}

interface CommunityFeedCache {
  pages?: CommunityFeedPage[];
}

type FeedInteractionPatch = Partial<
  Pick<FeedLikeablePost, "is_liked" | "likes_count"> & { is_saved: boolean }
>;

function updateFeedItem(
  item: FeedItem,
  postId: string,
  updater: (
    post: FeedLikeablePost & { is_saved?: boolean },
  ) => FeedInteractionPatch,
): FeedItem {
  const embedded = "type" in item && item.type === "post";
  const post = (embedded ? item.data : item) as FeedLikeablePost & {
    is_saved?: boolean;
  };
  if ((post?.id ?? item.id) !== postId) return item;

  const updated = { ...post, ...updater(post) };
  return embedded ? { ...item, data: updated } : updated;
}

interface PostDetailCache {
  id?: string;
  is_liked?: boolean;
  likes_count?: number;
  is_saved?: boolean;
}

// O detalhe do post (PostDetailModal) lê da query ["community-post", ...]
// (usePostById), não do cache do feed: sem atualizar essa query, curtir/
// salvar no detalhe gravava no servidor sem mudar coração/contagem na
// tela — clique aparentemente morto que convida a clicar de novo e desfazer.
const POST_DETAIL_QUERY_KEY = ["community-post"] as const;

function updatePostDetailCache(
  cache: PostDetailCache | null | undefined,
  postId: string,
  updater: (post: PostDetailCache) => FeedInteractionPatch,
): PostDetailCache | null | undefined {
  if (!cache || cache.id !== postId) return cache;
  return { ...cache, ...updater(cache) };
}

function updateFeedCache(
  cache: CommunityFeedCache | undefined,
  postId: string,
  updater: (
    post: FeedLikeablePost & { is_saved?: boolean },
  ) => FeedInteractionPatch,
): CommunityFeedCache | undefined {
  if (!cache?.pages) return cache;

  return {
    ...cache,
    pages: cache.pages.map((page) => ({
      ...page,
      feed: page.feed?.map((item) => updateFeedItem(item, postId, updater)),
      posts: page.posts?.map((item) => updateFeedItem(item, postId, updater)),
    })),
  };
}

/**
 * Hook de ações de post baseado exclusivamente no contexto de sessão canônico.
 */
export function usePostActions() {
  const { user, activeProfile: profileContext } = useSessionContext();

  const queryClient = useQueryClient();

  // Single-flight síncrono por ação+post: curtir/salvar são toggles que leem
  // o estado atual antes de inverter — dois cliques em voo (o card do feed
  // delega pra cá e não desabilita o botão) disparavam dois toggles e a
  // ação se desfazia. A trava é por post: outro post segue livre, e libera
  // ao assentar para o próximo clique ser o toggle legítimo.
  const togglesInFlight = useRef<Set<string>>(new Set());
  const runToggleOnce = (
    action: "like" | "save",
    postId: string,
    mutate: (
      postId: string,
      options: { onSettled: () => void },
    ) => void,
  ) => {
    const key = `${action}:${postId}`;
    if (togglesInFlight.current.has(key)) return;
    togglesInFlight.current.add(key);
    mutate(postId, {
      onSettled: () => {
        togglesInFlight.current.delete(key);
      },
    });
  };

  const likeMutation = useMutation({
    mutationFn: async (postId: string) => {
      if (!user || !profileContext) throw new Error("Usuário não autenticado");

      // Perfil inativo não pode executar interações sociais.
      if (!profileContext.isActive) {
        throw new Error("Você não tem permissão para curtir posts");
      }

      // Resolve current engagement before applying an explicit idempotent command.
      const hasLiked = await PostEngagementService.hasLikedPost(postId);

      if (hasLiked) {
        // Descurtir
        const result = await PostEngagementService.unlikePost(postId);
        if (!result.success) {
          throw new Error(result.error || "Erro ao descurtir post");
        }

        return { action: "unlike" };
      } else {
        // Curtir
        const result = await PostEngagementService.likePost(postId);
        if (!result.success) {
          throw new Error(result.error || "Erro ao curtir post");
        }

        // A notificação pertence ao fluxo de domínio após o like confirmado.
        return { action: "like" };
      }
    },
    // Optimistic update mantido igual
    onMutate: async (postId: string) => {
      await queryClient.cancelQueries({
        queryKey: communityFeedQueryKeys.root,
      });
      const previousFeeds = queryClient.getQueriesData<CommunityFeedCache>({
        queryKey: communityFeedQueryKeys.root,
      });
      const previousDetails =
        queryClient.getQueriesData<PostDetailCache | null>({
          queryKey: POST_DETAIL_QUERY_KEY,
        });

      const likePatch = (post: FeedLikeablePost): FeedInteractionPatch => {
        const isLiked = Boolean(post.is_liked);
        return {
          is_liked: !isLiked,
          likes_count: nextLikeCount(post.likes_count, isLiked),
        };
      };
      queryClient.setQueriesData(
        { queryKey: communityFeedQueryKeys.root },
        (old: CommunityFeedCache | undefined) =>
          updateFeedCache(old, postId, likePatch),
      );
      queryClient.setQueriesData(
        { queryKey: POST_DETAIL_QUERY_KEY },
        (old: PostDetailCache | null | undefined) =>
          updatePostDetailCache(old, postId, likePatch),
      );

      return { previousFeeds, previousDetails };
    },
    onError: (error: Error, _postId, context) => {
      context?.previousFeeds.forEach(([queryKey, data]) =>
        queryClient.setQueryData(queryKey, data),
      );
      context?.previousDetails.forEach(([queryKey, data]) =>
        queryClient.setQueryData(queryKey, data),
      );
      toast.error(error.message);
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: communityFeedQueryKeys.root });
      queryClient.invalidateQueries({ queryKey: POST_DETAIL_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: ["user-reputation"] });
    },
  });
  const saveMutation = useMutation({
    mutationFn: async (postId: string) => {
      if (!user || !profileContext) throw new Error("Usuário não autenticado");

      // Perfil inativo não pode executar interações sociais.
      if (!profileContext.isActive) {
        throw new Error("Você não tem permissão para salvar posts");
      }

      // Resolve current engagement before applying an explicit idempotent command.
      const hasSaved = await PostEngagementService.hasSavedPost(postId);

      if (hasSaved) {
        // Remover dos salvos
        const result = await PostEngagementService.unsavePost(postId);
        if (!result.success) {
          throw new Error(result.error || "Erro ao remover post dos salvos");
        }

        toast.success("Post removido dos salvos");
        return { action: "unsave" };
      } else {
        // Salvar
        const result = await PostEngagementService.savePost(postId);
        if (!result.success) {
          throw new Error(result.error || "Erro ao salvar post");
        }

        toast.success("Post salvo!");
        return { action: "save" };
      }
    },
    onMutate: async (postId: string) => {
      await queryClient.cancelQueries({
        queryKey: communityFeedQueryKeys.root,
      });
      const previousFeeds = queryClient.getQueriesData<CommunityFeedCache>({
        queryKey: communityFeedQueryKeys.root,
      });
      const previousDetails =
        queryClient.getQueriesData<PostDetailCache | null>({
          queryKey: POST_DETAIL_QUERY_KEY,
        });
      queryClient.setQueriesData(
        { queryKey: communityFeedQueryKeys.root },
        (old: CommunityFeedCache | undefined) =>
          updateFeedCache(old, postId, (post) => ({
            is_saved: !post.is_saved,
          })),
      );
      queryClient.setQueriesData(
        { queryKey: POST_DETAIL_QUERY_KEY },
        (old: PostDetailCache | null | undefined) =>
          updatePostDetailCache(old, postId, (post) => ({
            is_saved: !post.is_saved,
          })),
      );
      return { previousFeeds, previousDetails };
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: communityFeedQueryKeys.root });
      queryClient.invalidateQueries({ queryKey: POST_DETAIL_QUERY_KEY });
    },
    onError: (error: Error, _postId, context) => {
      context?.previousFeeds.forEach(([queryKey, data]) =>
        queryClient.setQueryData(queryKey, data),
      );
      context?.previousDetails.forEach(([queryKey, data]) =>
        queryClient.setQueryData(queryKey, data),
      );
      toast.error(error.message);
    },
  });

  const sharePost = async (postId: string) => {
    const { sharePost: sharePostLink } = await import(
      "@/core/posts/utils/postShare"
    );
    await sharePostLink({
      postId,
      title: "Post da Comunidade",
      onShared: profileContext
        ? () =>
            postService.recordPostShare(postId).catch((error) => {
              logger.warn("Failed to record post share:", error);
            })
        : undefined,
    });
  };

  const deleteMutation = useMutation({
    mutationFn: async (postId: string) => {
      if (!user || !profileContext) throw new Error("Usuário não autenticado");

      // Perfil inativo não pode executar interações sociais.
      if (!profileContext.isActive) {
        throw new Error("Você não tem permissão para deletar posts");
      }

      // Delete permanece no owner de Posts, que valida ownership no comando.
      await PostsFacade.mutations.deletePostByAuthor(postId, profileContext.id);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: communityFeedQueryKeys.root });
      toast.success("Post excluído");
    },
    onError: (error: Error) => {
      toast.error(error.message);
    },
  });

  return {
    likePost: (postId: string) =>
      runToggleOnce("like", postId, likeMutation.mutate),
    savePost: (postId: string) =>
      runToggleOnce("save", postId, saveMutation.mutate),
    sharePost,
    deletePost: deleteMutation.mutate,
    isLiking: likeMutation.isPending,
    isSaving: saveMutation.isPending,
    isDeleting: deleteMutation.isPending,
  };
}
