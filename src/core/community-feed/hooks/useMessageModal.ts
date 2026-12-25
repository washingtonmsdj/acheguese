import { useRef, useState } from "react";
import { toast } from "sonner";
import { profileService } from "@/core/profiles/services/ProfileService"; // SSOT
import { useCommunityDirectMessages } from "@/core/messaging/hooks/useCommunityDirectMessages";
import type { UnifiedPost } from "@/shared/types/posts";
import type { DirectMessageRecipientView } from "@/core/profiles/views/DirectMessageRecipientView";
import { logger } from "@/shared/utils/logger";

type ConversationPostContext = Parameters<
  ReturnType<typeof useCommunityDirectMessages>["createOrGetConversation"]
>[0];

function resolveConversationPostType(
  postType: UnifiedPost["type"],
): ConversationPostContext["type"] {
  if ((postType as string) === "alerta") return "alerta";
  if ((postType as string) === "achado") return "achado";
  if ((postType as string) === "civic_report") return "civic_report";
  return "recomendacao";
}

export function useMessageModal(
  currentProfileId?: string,
  communityId?: string,
) {
  const [isOpen, setIsOpen] = useState(false);
  const [selectedPost, setSelectedPost] = useState<UnifiedPost | null>(null);
  const [recipientProfile, setRecipientProfile] =
    useState<DirectMessageRecipientView | null>(null);
  const [conversationId, setConversationId] = useState<string | null>(null);
  // Sequência + dono da abertura: resposta de abertura anterior, de conta/
  // comunidade trocada ou já fechada nunca aplica destinatário/conversa.
  const openSequenceRef = useRef(0);
  const ownerRef = useRef({ currentProfileId, communityId });
  ownerRef.current = { currentProfileId, communityId };
  const conversationIdRef = useRef<string | null>(null);
  // Falha de abertura visível, amarrada ao dono (perfil+comunidade): clicar
  // em "mensagem" e nada acontecer (só logger) deixava o usuário sem saber
  // se falhou. Erro de outra conta/comunidade nunca é exibido.
  const [openErrorState, setOpenErrorState] = useState<{
    ownerKey: string;
    message: string;
  } | null>(null);
  const ownerKey = `${currentProfileId ?? ""}:${communityId ?? ""}`;
  const openError =
    openErrorState?.ownerKey === ownerKey ? openErrorState.message : null;

  const {
    createOrGetConversation,
    sendMessage,
    fetchMessages,
    loadOlderMessages,
    hasOlderMessages,
    isLoadingOlder,
    reportConversation,
    messages,
  } = useCommunityDirectMessages(communityId);

  const handleOpen = async (
    postId: string,
    recipientProfileId: string,
    sortedPosts: UnifiedPost[],
  ) => {
    if (!currentProfileId || !communityId) return;
    const sequence = ++openSequenceRef.current;
    const attemptOwnerKey = ownerKey;
    setOpenErrorState(null);
    const isCurrentOpen = () =>
      openSequenceRef.current === sequence &&
      ownerRef.current.currentProfileId === currentProfileId &&
      ownerRef.current.communityId === communityId;
    const failOpen = () => {
      // Só a tentativa vigente publica o erro (falha antiga não cobre a nova).
      if (isCurrentOpen()) {
        toast.error(
          "Não foi possível abrir a conversa. Verifique sua conexão e tente novamente.",
        );
        setOpenErrorState({
          ownerKey: attemptOwnerKey,
          message:
            "Não foi possível abrir a conversa. Verifique sua conexão e tente novamente.",
        });
      }
    };

    try {
      const post = sortedPosts.find((p) => p.id === postId);
      if (!post) return;

      // Destino amarrado: o modal promete mensagem ao autor da publicação.
      // Destinatário divergente do autor (ou o próprio remetente) nunca
      // cria conversa — fail-closed antes de qualquer escrita.
      const sameProfile = (a: unknown, b: unknown) =>
        typeof a === "string" &&
        typeof b === "string" &&
        a.toLowerCase() === b.toLowerCase();
      if (
        !sameProfile(recipientProfileId, post.author_profile_id) ||
        sameProfile(recipientProfileId, currentProfileId)
      ) {
        logger.error("Recipient does not match post author:", {
          postId,
          recipientProfileId,
        });
        return;
      }

      // SSOT: ProfileService para buscar dados do perfil
      const profileData =
        await profileService.getProfileById(recipientProfileId);
      if (!isCurrentOpen()) return;

      // O perfil exibido tem de ser o destinatário real da conversa;
      // divergência não abre o modal com uma pessoa e envia para outra.
      if (!profileData || !sameProfile(profileData.id, recipientProfileId)) {
        logger.error("Profile not found:", recipientProfileId);
        failOpen();
        return;
      }

      const newConversationId = await createOrGetConversation(
        {
          id: postId,
          title:
            post.content.substring(0, 50) +
            (post.content.length > 50 ? "..." : ""),
          imageUrl: post.images?.[0] || post.image_url,
          type: resolveConversationPostType(post.type),
        },
        recipientProfileId,
      );

      if (!isCurrentOpen()) return;
      if (!newConversationId) {
        logger.error("Error create conversa");
        failOpen();
        return;
      }

      // Histórico que não carregou não abre modal "vazio" (erro ≠ vazio).
      const historyLoaded = await fetchMessages(newConversationId);
      if (!isCurrentOpen()) return;
      if (!historyLoaded) {
        failOpen();
        return;
      }

      setSelectedPost(post);
      setRecipientProfile({
        id: profileData.id,
        displayName: profileData.display_name ?? profileData.name,
        avatarUrl: profileData.avatar_url ?? null,
        verified: profileData.verified ?? false,
      });
      conversationIdRef.current = newConversationId;
      setConversationId(newConversationId);
      setIsOpen(true);
    } catch (error) {
      logger.error("Error iniciar conversa:", error);
      failOpen();
    }
  };

  const handleClose = () => {
    // Fechar cancela abertura pendente: ela não reabre o modal depois.
    openSequenceRef.current += 1;
    conversationIdRef.current = null;
    setOpenErrorState(null);
    setIsOpen(false);
    setSelectedPost(null);
    setRecipientProfile(null);
    setConversationId(null);
  };

  const handleSend = async (messageText: string) => {
    if (!conversationId) return false;
    const success = await sendMessage(conversationId, messageText);
    if (success) {
      if (import.meta.env.DEV) {
        logger.info("Mensagem enviada com sucesso");
      }
    }
    return success;
  };

  const handleReport = async (): Promise<boolean> => {
    if (!conversationId) return false;
    const reported = await reportConversation(
      conversationId,
      "inappropriate_content",
    );
    // Só fecha se a conversa denunciada ainda for a aberta.
    if (reported && conversationIdRef.current === conversationId) {
      handleClose();
    } else if (!reported) {
      toast.error("Não foi possível enviar a denúncia. Tente novamente.");
    }
    return reported;
  };

  return {
    isOpen,
    selectedPost,
    recipientProfile,
    conversationId,
    openError,
    messages,
    loadOlderMessages,
    hasOlderMessages,
    isLoadingOlder,
    handleOpen,
    handleClose,
    handleSend,
    handleReport,
  };
}
