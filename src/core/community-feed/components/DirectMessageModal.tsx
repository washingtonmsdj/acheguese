import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { formatDistanceToNow } from "date-fns";
import {
  Clock,
  Flag,
  MessageCircle,
  MoreVertical,
  Send,
  Shield,
  X,
} from "lucide-react";

import type { CommunityDirectMessage } from "@/core/messaging";
import { useDmSendGuard } from "@/core/messaging/hooks/useDmSendGuard";
import { UserText } from "@/shared/components/UserText";
import { resolveMediaAssetSource } from "@/core/media";
import type { DirectMessageRecipientView } from "@/core/profiles/views/DirectMessageRecipientView";
import { useSessionContext } from "@/core/session";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@/shared/components/ui/avatar";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/shared/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";
import { Input } from "@/shared/components/ui/input";
import { ptBR } from "@/shared/utils/dateLocale";
import { logger } from "@/shared/utils/logger";

type PostContextType =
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

interface PostContext {
  id: string;
  title: string;
  imageUrl?: string;
  type: PostContextType;
}

interface DirectMessageModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Identidade da conversa: amarra rascunho/envio ao dono+conversa. */
  conversationId: string;
  postContext: PostContext;
  recipientProfile: DirectMessageRecipientView;
  currentProfileId: string;
  initialMessages?: CommunityDirectMessage[];
  onSendMessage?: (message: string) => Promise<boolean | void> | boolean | void;
  onReportConversation?: () => Promise<boolean | void> | boolean | void;
  onLoadOlderMessages?: () => Promise<boolean | void> | boolean | void;
  hasOlderMessages?: boolean;
  isLoadingOlderMessages?: boolean;
}

function getInitials(name: string): string {
  return name
    .split(" ")
    .map((part) => part[0] ?? "")
    .join("")
    .toUpperCase()
    .slice(0, 2);
}

function formatMessageTime(dateString: string): string {
  return formatDistanceToNow(new Date(dateString), {
    addSuffix: true,
    locale: ptBR,
  });
}

function getPostBadgeLabel(type: PostContextType): string {
  switch (type) {
    case "civic_report":
      return "Zeladoria";
    case "desapego":
      return "Classificado";
    case "recomendacao":
      return "Recomendacao";
    case "alerta":
      return "Alerta";
    default:
      return "Comunidade";
  }
}

export function DirectMessageModal({
  isOpen,
  onClose,
  conversationId,
  postContext,
  recipientProfile,
  currentProfileId: fallbackCurrentProfileId,
  initialMessages = [],
  onSendMessage,
  onReportConversation,
  onLoadOlderMessages,
  hasOlderMessages = false,
  isLoadingOlderMessages = false,
}: DirectMessageModalProps) {
  const { activeProfile } = useSessionContext();
  const currentProfileId = activeProfile?.id || fallbackCurrentProfileId || "";
  const postContextImage = resolveMediaAssetSource(
    postContext.imageUrl,
    "post_image",
  );
  // Rascunho e envio são por dono+conversa (mesma chave da inbox, 315B):
  // trocar de destinatário/conversa/perfil sem desmontar nunca carrega o
  // texto de uma conversa para outra, e voltar restaura o próprio.
  const draftKey = `${currentProfileId}:community:${conversationId}`;
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const newMessage = drafts[draftKey] ?? "";
  const setNewMessage = (value: string) =>
    setDrafts((current) => ({ ...current, [draftKey]: value }));
  const { runSend, isSending: isSendingKey } = useDmSendGuard();
  const isSending = isSendingKey(draftKey);
  // Falha de ação (enviar/denunciar/carregar anteriores) nunca é silêncio
  // (322B): erro visível amarrado a dono+destinatário+publicação.
  const actionErrorKey = `${currentProfileId}:${recipientProfile.id}:${postContext.id}`;
  const [actionError, setActionError] = useState<{
    key: string;
    message: string;
  } | null>(null);
  const visibleActionError =
    actionError?.key === actionErrorKey ? actionError.message : null;
  const messageListRef = useRef<HTMLDivElement>(null);
  // Rolagem amarrada à conversa e à leitura (mesmo desenho da inbox de
  // empresas): abrir/trocar de conversa e mensagem própria nova mostram o
  // fim; prepend de anteriores nunca move; mensagem do outro lado só
  // acompanha quem já está perto do fim.
  const followLatestRef = useRef(true);
  const scrollStateRef = useRef<{
    conversationKey: string;
    lastMessageId: string | null;
    messageCount: number;
    wasOpen: boolean;
  }>({
    conversationKey: "",
    lastMessageId: null,
    messageCount: 0,
    wasOpen: false,
  });
  const messages = useMemo(
    () =>
      [...initialMessages].sort((left, right) => {
        const timeDifference =
          new Date(left.created_at).getTime() -
          new Date(right.created_at).getTime();
        return timeDifference || left.id.localeCompare(right.id);
      }),
    [initialMessages],
  );

  // O conteúdo do Dialog monta depois do efeito de abertura: ao anexar o
  // container com o modal aberto, a conversa nasce no fim.
  const setMessageListRef = useCallback(
    (node: HTMLDivElement | null) => {
      messageListRef.current = node;
      if (node && isOpen) {
        followLatestRef.current = true;
        node.scrollTop = node.scrollHeight;
      }
    },
    [isOpen],
  );

  const conversationKey = `${currentProfileId}:${recipientProfile.id}:${postContext.id}`;
  useEffect(() => {
    const previous = scrollStateRef.current;
    const lastMessage = messages[messages.length - 1] ?? null;
    const lastMessageId = lastMessage?.id ?? null;
    scrollStateRef.current = {
      conversationKey,
      lastMessageId,
      messageCount: messages.length,
      wasOpen: isOpen,
    };
    if (!isOpen) return;

    const openedOrSwitched =
      !previous.wasOpen || previous.conversationKey !== conversationKey;
    const appended =
      !openedOrSwitched &&
      lastMessageId !== null &&
      lastMessageId !== previous.lastMessageId &&
      messages.length > previous.messageCount;
    const ownAppend =
      appended && lastMessage?.sender_profile_id === currentProfileId;
    if (!openedOrSwitched && !ownAppend && !(appended && followLatestRef.current)) {
      return;
    }
    followLatestRef.current = true;
    const list = messageListRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [conversationKey, currentProfileId, isOpen, messages]);

  const handleSendMessage = async () => {
    const messageText = newMessage.trim();
    if (!messageText || isSending || !onSendMessage) return;

    const sendKey = draftKey;
    const errorKey = actionErrorKey;
    setActionError(null);
    try {
      // Guard síncrono contra duplo clique/Enter, por conversa; só `true`
      // é sucesso — retorno vazio/erro/duplicado mantém o texto (nunca
      // sucesso falso), e limpar atinge só o rascunho que enviou.
      const outcome = await runSend(sendKey, async () =>
        onSendMessage(messageText),
      );
      if (outcome.status === "completed" && outcome.value === true) {
        setDrafts((current) =>
          (current[sendKey] ?? "").trim() === messageText
            ? { ...current, [sendKey]: "" }
            : current,
        );
      } else if (outcome.status === "completed") {
        setActionError({
          key: errorKey,
          message:
            "Não foi possível enviar a mensagem. O texto foi mantido; tente novamente.",
        });
      }
    } catch (error) {
      logger.error("Erro ao enviar mensagem:", error);
      setActionError({
        key: errorKey,
        message:
          "Não foi possível enviar a mensagem. O texto foi mantido; tente novamente.",
      });
    }
  };

  const handleLoadOlderMessages = async () => {
    if (!onLoadOlderMessages) return;
    const loadKey = actionErrorKey;
    setActionError(null);
    try {
      const loaded = await onLoadOlderMessages();
      if (loaded === false) {
        setActionError({
          key: loadKey,
          message:
            "Não foi possível carregar as mensagens anteriores. Tente novamente.",
        });
      }
    } catch (error) {
      logger.error("Erro ao carregar mensagens anteriores:", error);
      setActionError({
        key: loadKey,
        message:
          "Não foi possível carregar as mensagens anteriores. Tente novamente.",
      });
    }
  };

  const handleReportConversation = async () => {
    if (!onReportConversation) return;
    const reportKey = actionErrorKey;
    setActionError(null);
    try {
      const reported = await onReportConversation();
      if (reported === false) {
        setActionError({
          key: reportKey,
          message:
            "Não foi possível concluir a denúncia. Nada foi bloqueado; tente novamente.",
        });
      }
    } catch (error) {
      logger.error("Erro ao denunciar conversa:", error);
      setActionError({
        key: reportKey,
        message:
          "Não foi possível concluir a denúncia. Nada foi bloqueado; tente novamente.",
      });
    }
  };

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="flex max-h-[90dvh] max-w-md flex-col border-gray-800 bg-gray-900 p-0">
        <DialogHeader className="shrink-0 border-b border-gray-800 bg-gray-900 p-4">
          <div className="flex items-center justify-between gap-3">
            <DialogTitle className="text-lg font-semibold text-white">
              Mensagem direta
            </DialogTitle>
            <div className="flex items-center gap-1">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 text-muted-foreground"
                    type="button"
                    aria-label="Opcoes da conversa"
                  >
                    <MoreVertical className="h-4 w-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align="end"
                  className="border-gray-700 bg-gray-800"
                >
                  <DropdownMenuItem
                    onClick={() => void handleReportConversation()}
                    className="text-red-400 hover:bg-destructive/10 hover:text-red-300"
                  >
                    <Flag className="mr-2 h-4 w-4" />
                    Denunciar e bloquear
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
              <Button
                variant="ghost"
                size="icon"
                onClick={onClose}
                className="h-8 w-8 text-muted-foreground"
                type="button"
                aria-label="Fechar conversa"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          </div>

          <DialogDescription className="sr-only">
            Envie uma mensagem privada ao autor desta publicacao da comunidade.
          </DialogDescription>

          <div className="mt-3 flex items-center gap-3 rounded-lg bg-gray-800/50 p-2">
            {postContextImage ? (
              <div className="h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-gray-700">
                <img
                  src={postContextImage}
                  alt=""
                  className="h-full w-full object-cover"
                  loading="lazy"
                  decoding="async"
                  width={40}
                  height={40}
                />
              </div>
            ) : null}
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-medium text-white">
                {postContext.title}
              </p>
              <Badge
                variant="secondary"
                className="mt-1 border-0 bg-teal-500/20 px-1.5 py-0 text-[13px] text-teal-200"
              >
                {getPostBadgeLabel(postContext.type)}
              </Badge>
            </div>
          </div>

          <div className="mt-2 flex items-center gap-2">
            <Avatar className="h-7 w-7 border border-gray-700">
              <AvatarImage src={recipientProfile.avatarUrl ?? undefined} />
              <AvatarFallback className="bg-teal-600 text-xs text-white">
                {getInitials(recipientProfile.displayName)}
              </AvatarFallback>
            </Avatar>
            <span className="truncate text-sm font-medium text-white">
              {recipientProfile.displayName}
            </span>
            {recipientProfile.verified ? (
              <Shield className="h-3.5 w-3.5 shrink-0 text-primary" />
            ) : null}
          </div>
        </DialogHeader>

        <div
          ref={setMessageListRef}
          role="log"
          aria-label="Histórico da conversa"
          onScroll={(event) => {
            const list = event.currentTarget;
            followLatestRef.current =
              list.scrollHeight - list.scrollTop - list.clientHeight <= 80;
          }}
          className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3"
        >
          {hasOlderMessages ? (
            <div className="flex justify-center">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={isLoadingOlderMessages}
                onClick={() => void handleLoadOlderMessages()}
                className="text-xs text-muted-foreground"
              >
                {isLoadingOlderMessages
                  ? "Carregando..."
                  : "Ver mensagens anteriores"}
              </Button>
            </div>
          ) : null}

          {messages.length === 0 ? (
            <div className="py-8 text-center text-muted-foreground">
              <MessageCircle className="mx-auto mb-2 h-10 w-10 opacity-50" />
              <p className="text-xs">
                Inicie uma conversa sobre esta publicacao
              </p>
            </div>
          ) : (
            messages.map((message) => {
              const isMine = message.sender_profile_id === currentProfileId;
              return (
                <div
                  key={message.id}
                  className={`flex ${isMine ? "justify-end" : "justify-start"}`}
                >
                  <div
                    className={`max-w-[85%] rounded-2xl px-3 py-2 ${
                      isMine
                        ? "bg-teal-500 text-gray-950"
                        : "bg-gray-800 text-gray-100"
                    }`}
                  >
                    <UserText
                      text={
                        message.is_removed
                          ? "Mensagem removida pela moderacao"
                          : message.body
                      }
                      className="text-sm leading-relaxed"
                    />
                    <div
                      className={`mt-1 flex items-center gap-1 text-[13px] ${
                        isMine ? "text-foreground" : "text-muted-foreground"
                      }`}
                    >
                      <Clock className="h-2.5 w-2.5" />
                      <span>{formatMessageTime(message.created_at)}</span>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="shrink-0 border-t border-gray-800 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          {visibleActionError ? (
            <p
              role="alert"
              className="mb-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive"
            >
              {visibleActionError}
            </p>
          ) : null}
          <div className="flex items-center gap-2">
            <Input
              value={newMessage}
              onChange={(event) => setNewMessage(event.target.value)}
              placeholder="Digite sua mensagem..."
              className="h-10 min-w-0 flex-1 border-gray-700 bg-gray-800 text-white placeholder:text-muted-foreground"
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  void handleSendMessage();
                }
              }}
              disabled={isSending}
              maxLength={4000}
              aria-label="Mensagem"
            />
            <Button
              onClick={() => void handleSendMessage()}
              disabled={!newMessage.trim() || isSending}
              className="h-10 w-10 shrink-0 bg-teal-500 p-0 text-gray-950 hover:bg-teal-400"
              type="button"
              aria-label="Enviar mensagem"
            >
              <Send className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
