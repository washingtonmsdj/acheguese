import {
  FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ArrowLeft,
  Building2,
  Loader2,
  MessageCircle,
  Search,
  Send,
} from "lucide-react";
import { useNavigate, useParams } from "react-router-dom";

import {
  getMessagingProvider,
  isMessagingProviderId,
  messagingRoutes,
  type MessagingInboxMessage,
  type MessagingInboxProvider,
  type MessagingInboxThread,
  type MessagingMessageCursor,
  type MessagingProviderId,
  type MessagingThreadCursor,
} from "@/core/messaging";
import { useDmSendGuard } from "@/core/messaging/hooks/useDmSendGuard";
import { useSessionContext } from "@/core/session/hooks/useSessionContext";
import { Avatar, AvatarFallback, AvatarImage } from "@/shared/components/ui/avatar";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { cn } from "@/shared/utils/cn";
import { logger } from "@/shared/utils/logger";
import { ActiveProfileIdentity, type ActiveProfileIdentityData } from "@/shared/components/ActiveProfileIdentity";
import {
  mergeOlderMessagePage,
  mergeThreadPage,
} from "./mensagensPagination";
import "./MensagensPage.css";

function formatTimestamp(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";

  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}


function initials(value: string): string {
  return value
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");
}

function messageTime(value: string): number {
  const time = new Date(value).getTime();
  return Number.isNaN(time) ? Number.POSITIVE_INFINITY : time;
}

// Ordem canonica da conversa: createdAt asc, id asc (a pagina do servico
// vem newest-first e e invertida). Evento realtime atrasado/replay entra
// na posicao cronologica, nunca anexado no fim como se fosse o mais novo.
function insertMessageInOrder(
  current: MessagingInboxMessage[],
  message: MessagingInboxMessage,
): MessagingInboxMessage[] {
  if (current.some((item) => item.id === message.id)) return current;
  return [...current, message].sort((a, b) => {
    const byTime = messageTime(a.createdAt) - messageTime(b.createdAt);
    return byTime !== 0 ? byTime : a.id.localeCompare(b.id);
  });
}

// Preview da inbox so avanca: evento atrasado nao regride
// lastMessageAt/texto nem rebaixa a conversa na ordenacao, e corpo de
// mensagem removida nunca aparece na lista (a bolha ja mascara).
function advanceThreadPreview(
  thread: MessagingInboxThread,
  message: MessagingInboxMessage,
): MessagingInboxThread {
  const incoming = messageTime(message.createdAt);
  if (!Number.isFinite(incoming) || incoming < messageTime(thread.lastMessageAt)) {
    return thread;
  }
  return {
    ...thread,
    lastMessageAt: message.createdAt,
    lastMessageText: message.isRemoved ? "Mensagem removida" : message.body,
    unreadCount: 0,
  };
}

export interface MensagensPageProps {
  providerIds: readonly MessagingProviderId[];
}

export type MessagingScreenProvider = Omit<MessagingInboxProvider, "subscribeToThread"> & {
  subscribeToThread(threadId: string, callback: (message: MessagingInboxMessage) => void): { unsubscribe(): void };
};

export default function MensagensPage({ providerIds }: MensagensPageProps) {
  const { activeProfile, isLoading } = useSessionContext();
  const providers = useMemo(
    () => providerIds.map(getMessagingProvider).filter((provider): provider is MessagingInboxProvider => provider !== null),
    [providerIds],
  );
  return <MessagingInboxScreen key={activeProfile?.id ?? "no-profile"} providers={providers} activeProfile={activeProfile} sessionLoading={isLoading} />;
}

/** Shared screen; real and isolated preview adapters supply the same contract. */
export function MessagingInboxScreen({ providers, activeProfile, sessionLoading = false }: {
  providers: readonly MessagingScreenProvider[];
  activeProfile: ActiveProfileIdentityData | null;
  sessionLoading?: boolean;
}) {
  const navigate = useNavigate();
  const { providerId, threadId } = useParams<{
    providerId?: string;
    threadId?: string;
  }>();

  const [threads, setThreads] = useState<MessagingInboxThread[]>([]);
  const [messages, setMessages] = useState<MessagingInboxMessage[]>([]);
  // Estado publicado tem dono: conversas pertencem ao perfil que as
  // carregou e mensagens a conversa (perfil+provider+thread) que as
  // carregou. Trocar de perfil nao exibe a caixa do anterior, nem
  // quando a carga nova falha (erro nao vira caixa alheia).
  const [threadsOwnerId, setThreadsOwnerId] = useState<string | null>(null);
  const threadsOwnerRef = useRef<string | null>(null);
  const [messagesOwnerKey, setMessagesOwnerKey] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const draftKey = `${activeProfile?.id ?? ""}:${providerId ?? ""}:${threadId ?? ""}`;
  const currentConversationRef = useRef(draftKey);
  useEffect(() => { currentConversationRef.current = draftKey; }, [draftKey]);
  const draft = drafts[draftKey] ?? "";
  const setDraft = (value: string) => setDrafts((current) => ({ ...current, [draftKey]: value }));
  // Cursor da lista por provider, amarrado ao perfil+busca que o produziu:
  // trocar de conta ou de busca nunca pagina com cursor alheio.
  const inboxKey = `${activeProfile?.id ?? ""}:${search.trim()}`;
  const inboxKeyRef = useRef(inboxKey);
  useEffect(() => { inboxKeyRef.current = inboxKey; }, [inboxKey]);
  const [threadPage, setThreadPage] = useState<{
    key: string;
    cursors: Partial<Record<MessagingProviderId, MessagingThreadCursor | null>>;
  }>({ key: "", cursors: {} });
  const threadCursors = useMemo(
    () => (threadPage.key === inboxKey ? threadPage.cursors : {}),
    [inboxKey, threadPage],
  );
  const hasOlderThreads = providers.some(
    (provider) => threadCursors[provider.id] != null,
  );
  const [loadingOlderThreads, setLoadingOlderThreads] = useState(false);
  const [olderThreadsError, setOlderThreadsError] = useState<string | null>(null);
  const [inboxLoading, setInboxLoading] = useState(true);
  const inboxGenerationRef = useRef(0);
  const [messageCursor, setMessageCursor] = useState<MessagingMessageCursor | null>(null);
  const [loadingOlderMessages, setLoadingOlderMessages] = useState(false);
  const [olderMessagesError, setOlderMessagesError] = useState<string | null>(null);
  const [threadLoading, setThreadLoading] = useState(false);
  // Mark-as-read é efeito de abrir, não condição (284B): falha tem
  // estado próprio, mensagens ficam visíveis, unread só zera após ack.
  const [markReadError, setMarkReadError] = useState<string | null>(null);
  const [markingRead, setMarkingRead] = useState(false);
  const confirmedReadThreadsRef = useRef<Set<string>>(new Set());
  const { runSend, isSending } = useDmSendGuard();
  const sending = isSending(draftKey);
  const [inboxError, setInboxError] = useState<string | null>(null);
  const [threadError, setThreadError] = useState<string | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);
  const [threadReloadNonce, setThreadReloadNonce] = useState(0);
  const messageListRef = useRef<HTMLDivElement>(null);
  const pendingOlderScrollRef = useRef<{ top: number; height: number } | null>(
    null,
  );
  const followLatestRef = useRef(true);
  const [awayFromLatest, setAwayFromLatest] = useState(false);
  const ownedThreads = useMemo(
    () => (threadsOwnerId === (activeProfile?.id ?? null) ? threads : []),
    [threads, threadsOwnerId, activeProfile],
  );
  const visibleThreads = unreadOnly
    ? ownedThreads.filter((thread) => thread.unreadCount > 0)
    : ownedThreads;
  const visibleMessages = messagesOwnerKey === draftKey ? messages : [];
  const inboxPending =
    inboxLoading ||
    (activeProfile !== null && threadsOwnerId !== activeProfile.id);
  const threadPending =
    threadLoading || (Boolean(threadId) && messagesOwnerKey !== draftKey);

  const showLatestMessages = useCallback(() => {
    followLatestRef.current = true;
    setAwayFromLatest(false);
    const list = messageListRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, []);

  useEffect(() => {
    const pendingScroll = pendingOlderScrollRef.current;
    if (pendingScroll) {
      // Prepend de anteriores: manter o ponto de leitura, sem pular ao fim.
      pendingOlderScrollRef.current = null;
      const list = messageListRef.current;
      if (list) {
        list.scrollTop = pendingScroll.top + (list.scrollHeight - pendingScroll.height);
      }
      return;
    }
    if (followLatestRef.current) showLatestMessages();
  }, [messages, threadLoading, showLatestMessages]);

  const activeProvider = useMemo<MessagingScreenProvider | null>(() => {
    if (!isMessagingProviderId(providerId)) return null;
    return providers.find((provider) => provider.id === providerId) ?? null;
  }, [providerId, providers]);

  const selectedThread = useMemo(
    () =>
      ownedThreads.find(
        (thread) =>
          thread.providerId === providerId && thread.threadId === threadId,
      ) ?? null,
    [providerId, threadId, ownedThreads],
  );

  const attemptMarkThreadRead = useCallback(async () => {
    if (!activeProfile || !activeProvider || !providerId || !threadId) return;
    const conversation = draftKey;
    setMarkingRead(true);
    try {
      await activeProvider.markThreadRead(activeProfile.id, threadId);
      confirmedReadThreadsRef.current.add(`${providerId}:${threadId}`);
      setThreads((current) =>
        current.map((thread) =>
          thread.providerId === providerId && thread.threadId === threadId
            ? { ...thread, unreadCount: 0 }
            : thread,
        ),
      );
      if (currentConversationRef.current === conversation) setMarkReadError(null);
    } catch (cause) {
      logger.error("[MessagingInbox] failed to mark thread as read", cause);
      if (currentConversationRef.current === conversation) {
        setMarkReadError("A conversa foi aberta, mas não foi possível marcá-la como lida.");
      }
    } finally {
      if (currentConversationRef.current === conversation) setMarkingRead(false);
    }
  }, [activeProfile, activeProvider, draftKey, providerId, threadId]);


  // The open conversation's confirmed state (title, blocked/closed) must not
  // depend on it surviving the inbox list: a search that excludes it, or a
  // deep link to a thread outside the loaded page, used to erase that state
  // and re-enable the composer for a blocked/closed conversation
  // (fail-open). Remember the last confirmed metadata bound to this exact
  // profile:provider:thread; absence of any confirmed state keeps sending
  // disabled instead of presuming the conversation is open.
  const [knownOpenThread, setKnownOpenThread] = useState<{
    key: string;
    thread: MessagingInboxThread;
  } | null>(null);
  useEffect(() => {
    if (!selectedThread) return;
    setKnownOpenThread((current) =>
      current?.key === draftKey && current.thread === selectedThread
        ? current
        : { key: draftKey, thread: selectedThread },
    );
  }, [draftKey, selectedThread]);
  const openThread =
    selectedThread ??
    (knownOpenThread?.key === draftKey ? knownOpenThread.thread : null);
  const openThreadStateUnknown = Boolean(threadId) && !openThread;
  const sendUnavailableReason = openThread?.closedAt
    ? "Esta conversa está encerrada."
    : openThread?.blockedByMe || openThread?.blockedByOther
      ? "O envio está indisponível nesta conversa por bloqueio."
      : openThreadStateUnknown
        ? inboxLoading
          ? "Confirmando o estado desta conversa…"
          : "Não foi possível confirmar o estado desta conversa na lista. O envio fica indisponível até ela ser localizada."
        : null;

  const loadInbox = useCallback(async () => {
    // A fresh first page (profile or search change) resets every cursor and
    // invalidates any in-flight "load more" from the previous query.
    const generation = ++inboxGenerationRef.current;
    setThreadPage({ key: "", cursors: {} });
    setLoadingOlderThreads(false);
    setOlderThreadsError(null);

    if (!activeProfile) {
      setThreads([]);
      threadsOwnerRef.current = null;
      setThreadsOwnerId(null);
      setThreadPage({ key: "", cursors: {} });
      setInboxLoading(false);
      return;
    }
    const profileId = activeProfile.id;

    const key = `${activeProfile.id}:${search.trim()}`;
    setInboxLoading(true);
    setInboxError(null);
    setOlderThreadsError(null);
    try {
      const pages = await Promise.all(
        providers.map((provider) =>
          provider.listThreads({
            profileId,
            limit: 40,
            search: search.trim() || undefined,
          }),
        ),
      );

      if (inboxGenerationRef.current !== generation) return;
      setThreads(
        mergeThreadPage([], pages.flatMap((page) => page.items)).map((thread) =>
          confirmedReadThreadsRef.current.has(`${thread.providerId}:${thread.threadId}`)
            ? { ...thread, unreadCount: 0 }
            : thread,
        ),
      );
      setThreadPage({
        key,
        cursors: Object.fromEntries(
          providers.map((provider, index) => [
            provider.id,
            pages[index]?.nextCursor ?? null,
          ]),
        ),
      });
      threadsOwnerRef.current = profileId;
      setThreadsOwnerId(profileId);
    } catch (cause) {
      if (inboxGenerationRef.current !== generation) return;
      logger.error("[MessagingInbox] failed to load threads", cause);
      if (threadsOwnerRef.current !== profileId) {
        // Falha da conta nova nao mantem a caixa da anterior: adota o
        // dono com lista vazia. Recarga do mesmo dono preserva a lista.
        setThreads([]);
        threadsOwnerRef.current = profileId;
        setThreadsOwnerId(profileId);
      }
      setInboxError("Não foi possível carregar suas conversas.");
    } finally {
      if (inboxGenerationRef.current === generation) setInboxLoading(false);
    }
  }, [activeProfile, providers, search]);

  const loadOlderThreads = useCallback(async () => {
    if (!activeProfile || loadingOlderThreads) return;
    const key = inboxKey;
    const pending = providers.filter(
      (provider) => threadCursors[provider.id] != null,
    );
    if (pending.length === 0) return;

    setLoadingOlderThreads(true);
    setOlderThreadsError(null);
    try {
      const pages = await Promise.all(
        pending.map((provider) =>
          provider.listThreads({
            profileId: activeProfile.id,
            limit: 40,
            search: search.trim() || undefined,
            cursor: threadCursors[provider.id],
          }),
        ),
      );
      if (inboxKeyRef.current !== key) return;
      setThreads((current) =>
        mergeThreadPage(current, pages.flatMap((page) => page.items)).map(
          (thread) =>
            confirmedReadThreadsRef.current.has(
              `${thread.providerId}:${thread.threadId}`,
            )
              ? { ...thread, unreadCount: 0 }
              : thread,
        ),
      );
      setThreadPage((current) =>
        current.key !== key
          ? current
          : {
              key,
              cursors: {
                ...current.cursors,
                ...Object.fromEntries(
                  pending.map((provider, index) => [
                    provider.id,
                    pages[index]?.nextCursor ?? null,
                  ]),
                ),
              },
            },
      );
    } catch (cause) {
      if (inboxKeyRef.current !== key) return;
      logger.error("[MessagingInbox] failed to load older threads", cause);
      setOlderThreadsError(
        "Não foi possível carregar conversas anteriores. Tente novamente.",
      );
    } finally {
      setLoadingOlderThreads(false);
    }
  }, [activeProfile, inboxKey, loadingOlderThreads, providers, search, threadCursors]);

  const handleSearchChange = (value: string) => {
    inboxGenerationRef.current += 1;
    setThreadPage({ key: "", cursors: {} });
    setLoadingOlderThreads(false);
    setOlderThreadsError(null);
    setSearch(value);
  };

  useEffect(() => {
    const timeout = globalThis.setTimeout(() => {
      void loadInbox();
    }, search ? 250 : 0);

    return () => {
      globalThis.clearTimeout(timeout);
      // Onda 303B: busca/perfil mudou (ou a tela desmontou) antes de a
      // requisicao assentar — ela nao e mais a vigente e nao pode publicar
      // threads/erro nem encerrar o loading da busca atual. O guarda de
      // geracao do loadInbox (paginacao) ja cobre a corrida entre buscas;
      // este incremento cobre a janela do debounce e o desmonte.
      inboxGenerationRef.current += 1;
    };
  }, [loadInbox, search]);

  useEffect(() => {
    if (!providerId || !threadId || !activeProfile) {
      setMessages([]);
      setMessageCursor(null);
      setLoadingOlderMessages(false);
      setOlderMessagesError(null);
      return;
    }

    if (!activeProvider) {
      navigate(messagingRoutes.inbox(), { replace: true });
      return;
    }

    let disposed = false;
    followLatestRef.current = true;
    setAwayFromLatest(false);
    setMessages([]);
    setMessageCursor(null);
    setLoadingOlderMessages(false);
    setOlderMessagesError(null);
    setThreadLoading(true);
    setThreadError(null);
    setMarkReadError(null);

    void activeProvider
      .listMessagePage({
        profileId: activeProfile.id,
        threadId,
        limit: 50,
      })
      .then((page) => {
        if (disposed) return;
        setMessages(page.items);
        setMessagesOwnerKey(`${activeProfile.id}:${providerId}:${threadId}`);
        setMessageCursor(page.nextCursor);
        void attemptMarkThreadRead();
      })
      .catch((cause) => {
        if (disposed) return;
        logger.error("[MessagingInbox] failed to load thread", cause);
        setMessages([]);
        setMessagesOwnerKey(`${activeProfile.id}:${providerId}:${threadId}`);
        setThreadError("Não foi possível abrir esta conversa.");
      })
      .finally(() => {
        if (!disposed) setThreadLoading(false);
      });

    const subscription = activeProvider.subscribeToThread(threadId, (message) => {
      if (disposed) return;
      // Onda 305B: evento de outra conversa/provider nao entra na aberta
      // nem a marca como lida, mesmo se o canal entregar fora do filtro.
      if (message.providerId !== providerId || message.threadId !== threadId) return;
      setMessages((current) => insertMessageInOrder(current, message));
      setThreads((current) =>
        current
          .map((thread) =>
            thread.providerId === providerId && thread.threadId === threadId
              ? advanceThreadPreview(thread, message)
              : thread,
          )
          .sort(
            (a, b) =>
              new Date(b.lastMessageAt).getTime() -
              new Date(a.lastMessageAt).getTime(),
          ),
      );
      if (message.senderProfileId !== activeProfile.id) {
        confirmedReadThreadsRef.current.delete(`${providerId}:${threadId}`);
      }
      void attemptMarkThreadRead();
    });

    return () => {
      disposed = true;
      subscription.unsubscribe();
    };
  }, [activeProfile, activeProvider, attemptMarkThreadRead, navigate, providerId, threadId, threadReloadNonce]);

  async function loadOlderMessages() {
    if (
      !activeProfile ||
      !activeProvider ||
      !threadId ||
      !messageCursor ||
      loadingOlderMessages ||
      threadLoading
    ) {
      return;
    }

    const conversation = draftKey;
    const cursor = messageCursor;
    const list = messageListRef.current;
    const previousScrollHeight = list?.scrollHeight ?? 0;
    const previousScrollTop = list?.scrollTop ?? 0;
    // Prepending history must not yank the reader to the latest message.
    followLatestRef.current = false;
    setLoadingOlderMessages(true);
    setOlderMessagesError(null);
    try {
      const page = await activeProvider.listMessagePage({
        profileId: activeProfile.id,
        threadId,
        limit: 50,
        cursor,
      });
      if (currentConversationRef.current !== conversation) return;
      pendingOlderScrollRef.current = {
        top: previousScrollTop,
        height: previousScrollHeight,
      };
      setMessages((current) => mergeOlderMessagePage(current, page.items));
      setMessageCursor(page.nextCursor);
      // Keep the previously visible message at the same viewport position.
      globalThis.requestAnimationFrame(() => {
        const currentList = messageListRef.current;
        if (currentList && currentConversationRef.current === conversation) {
          currentList.scrollTop =
            previousScrollTop + (currentList.scrollHeight - previousScrollHeight);
        }
      });
    } catch (cause) {
      if (currentConversationRef.current !== conversation) return;
      logger.error("[MessagingInbox] failed to load older messages", cause);
      // Keep loaded messages and the cursor untouched so the user can retry.
      setOlderMessagesError("Não foi possível carregar mensagens anteriores.");
    } finally {
      if (currentConversationRef.current === conversation) {
        setLoadingOlderMessages(false);
      }
    }
  }

  async function handleSend(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (
      !activeProfile ||
      !activeProvider ||
      !threadId ||
      !draft.trim() ||
      sending ||
      threadPending ||
      sendUnavailableReason
    ) {
      return;
    }

    setSendError(null);
    const sentDraft = draft;
    const sentDraftKey = draftKey;
    try {
      // Guard síncrono por conversa (onda 281): estado sozinho não
      // bloqueia dois submits antes do re-render.
      const outcome = await runSend(sentDraftKey, () =>
        activeProvider.sendMessage({
          profileId: activeProfile.id,
          threadId,
          body: sentDraft,
        }),
      );
      if (outcome.status === "duplicate") return;
      const message = outcome.value;
      setDrafts((current) =>
        current[sentDraftKey] === sentDraft
          ? { ...current, [sentDraftKey]: "" }
          : current,
      );
      if (message.providerId !== providerId || message.threadId !== threadId) {
        // Onda 305B: resposta de outra conversa nao e anexada nem vira
        // preview — sucesso nao confirmado nesta conversa, sem fingir
        // envio nela. O rascunho da conversa de origem ja foi limpo acima
        // (o servidor aceitou o envio; o retorno e que veio divergente).
        logger.error("[MessagingInbox] send returned a message from another thread", message);
        if (currentConversationRef.current === sentDraftKey) {
          setSendError("Não foi possível confirmar o envio nesta conversa.");
        }
        return;
      }
      if (currentConversationRef.current === draftKey) {
        followLatestRef.current = true;
        if (messagesOwnerKey === draftKey) {
          setMessages((current) => insertMessageInOrder(current, message));
        } else {
          setMessages([message]);
          setMessagesOwnerKey(draftKey);
        }
      }
      setThreads((current) =>
        current
          .map((thread) =>
            thread.providerId === providerId && thread.threadId === threadId
              ? advanceThreadPreview(thread, message)
              : thread,
          )
          .sort(
            (a, b) =>
              new Date(b.lastMessageAt).getTime() -
              new Date(a.lastMessageAt).getTime(),
          ),
      );
    } catch (cause) {
      logger.error("[MessagingInbox] failed to send message", cause);
      if (currentConversationRef.current === draftKey) setSendError("Não foi possível enviar a mensagem.");
    }
  }

  if (sessionLoading) {
    return (
      <main
        id="main-content"
        tabIndex={-1}
        className="flex min-h-[100dvh] items-center justify-center bg-background"
      >
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </main>
    );
  }

  if (!activeProfile) {
    return (
      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto flex min-h-[100dvh] max-w-xl items-center px-5"
      >
        <div className="w-full rounded-2xl border bg-card p-6 text-center">
          <MessageCircle className="mx-auto h-8 w-8 text-primary" />
          <h1 className="mt-4 text-xl font-semibold">Mensagens</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Selecione um perfil ativo para acessar suas conversas.
          </p>
        </div>
      </main>
    );
  }

  return (
    <main
      id="main-content"
      tabIndex={-1}
      data-page="messaging-inbox"
      className="messaging-inbox min-h-0 bg-background text-foreground"
    >
      <header className="messaging-inbox__profile" aria-label="Perfil usado nesta caixa de mensagens">
        <ActiveProfileIdentity profile={activeProfile} context="conversando como" />
      </header>
      <div className="mx-auto grid h-full w-full max-w-7xl md:grid-cols-[22rem_minmax(0,1fr)]">
        <aside
          aria-label="Conversas"
          aria-busy={inboxPending}
          className={cn(
            "min-h-0 border-r bg-card/40",
            threadId ? "hidden md:flex md:flex-col" : "flex flex-col",
          )}
        >
          <div className="border-b p-4">
            <div className="flex items-center gap-3">
              <MessageCircle className="h-5 w-5 text-primary" />
              <div>
                <h1 className="font-semibold">Mensagens</h1>
              </div>
            </div>
            <div className="relative mt-4">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(event) => handleSearchChange(event.target.value)}
                placeholder="Buscar conversa"
                className="pl-9"
                aria-label="Buscar conversas"
              />
            </div>
            <label className="mt-3 flex min-h-11 items-center gap-2 text-sm text-foreground">
              <input type="checkbox" checked={unreadOnly} onChange={(event) => setUnreadOnly(event.target.checked)} className="h-4 w-4 accent-primary" />
              Somente não lidas
            </label>
            {inboxError ? (
              <div className="mt-3">
                <p className="text-sm text-destructive" role="alert">{inboxError}</p>
                <Button type="button" variant="outline" className="mt-2 min-h-11" onClick={() => void loadInbox()}>
                  Tentar novamente
                </Button>
              </div>
            ) : null}
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto">
            {inboxPending ? (
              <div className="flex justify-center p-8">
                <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
              </div>
            ) : visibleThreads.length === 0 ? (
              <div className="p-6 text-center text-sm text-muted-foreground">
                {inboxError ? "Suas conversas não puderam ser carregadas." : unreadOnly ? (hasOlderThreads ? "Nenhuma conversa não lida entre as carregadas. Carregue mais conversas para continuar." : "Nenhuma conversa não lida nesta busca.") : search.trim() ? "Nenhuma conversa corresponde à sua busca." : "Nenhuma conversa ainda."}
              </div>
            ) : (
              <div className="divide-y">
                {visibleThreads.map((thread) => (
                  <button
                    key={`${thread.providerId}:${thread.threadId}`}
                    type="button"
                    aria-pressed={selectedThread?.threadId === thread.threadId && selectedThread.providerId === thread.providerId}
                    onClick={() => navigate(messagingRoutes.thread(thread.providerId, thread.threadId))}
                    className={cn(
                      "flex w-full gap-3 p-3 text-left transition hover:bg-muted sm:p-4",
                      selectedThread?.threadId === thread.threadId &&
                        selectedThread.providerId === thread.providerId &&
                        "bg-primary/10",
                    )}
                  >
                    <Avatar className="h-11 w-11">
                      <AvatarImage
                        src={thread.avatarUrl ?? undefined}
                        alt=""
                      />
                      <AvatarFallback>
                        {initials(thread.title) || (
                          <Building2 className="h-4 w-4" />
                        )}
                      </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <p className="truncate text-sm font-semibold">
                          {thread.title}
                        </p>
                        <span className="shrink-0 text-[0.68rem] text-muted-foreground">
                          {formatTimestamp(thread.lastMessageAt)}
                        </span>
                      </div>
                      {thread.subtitle ? (
                        <p className="truncate text-xs text-muted-foreground">
                          {thread.subtitle}
                        </p>
                      ) : null}
                      <div className="mt-1 flex items-center gap-2">
                        <p className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
                          {thread.lastMessageText || "Conversa iniciada"}
                        </p>
                        {thread.unreadCount > 0 ? (
                          <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-[0.65rem] font-semibold text-primary-foreground">
                            {thread.unreadCount}
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
          {hasOlderThreads ? (
            <div className="border-t p-3">
              {olderThreadsError ? (
                <p className="mb-2 text-sm text-destructive" role="alert">
                  {olderThreadsError}
                </p>
              ) : null}
              <Button
                type="button"
                variant="outline"
                className="w-full"
                disabled={loadingOlderThreads || inboxLoading}
                onClick={() => void loadOlderThreads()}
              >
                {loadingOlderThreads ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : null}
                Carregar mais conversas anteriores
              </Button>
            </div>
          ) : null}
        </aside>

        <section
          aria-label="Conversa selecionada"
          className={cn(
            "min-h-0 flex-col",
            threadId ? "flex" : "hidden md:flex",
          )}
        >
          {!threadId ? (
            <div className="flex flex-1 items-center justify-center p-8 text-center">
              <div>
                <MessageCircle className="mx-auto h-9 w-9 text-muted-foreground" />
                <h2 className="mt-4 font-semibold">Selecione uma conversa</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Suas conversas com empresas aparecem aqui.
                </p>
              </div>
            </div>
          ) : (
            <>
              <header className="flex min-h-16 items-center gap-3 border-b px-4">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="md:hidden"
                  onClick={() => navigate(messagingRoutes.inbox())}
                  aria-label="Voltar para conversas"
                >
                  <ArrowLeft className="h-4 w-4" />
                </Button>
                <Avatar className="h-9 w-9">
                  <AvatarImage
                    src={openThread?.avatarUrl ?? undefined}
                    alt=""
                  />
                  <AvatarFallback>
                    {initials(openThread?.title ?? "") || (
                      <Building2 className="h-4 w-4" />
                    )}
                  </AvatarFallback>
                </Avatar>
                <div className="min-w-0">
                  <h2 className="break-words text-sm font-semibold">
                    {openThread?.title ?? "Conversa"}
                  </h2>
                  <p className="truncate text-xs text-muted-foreground">
                    {openThread?.subtitle ?? "Mensagem privada"}
                  </p>
                </div>
              </header>

              <div
                ref={messageListRef}
                role="log"
                aria-label="Histórico da conversa"
                aria-live="polite"
                aria-busy={threadPending}
                onScroll={(event) => {
                  const list = event.currentTarget;
                  const away = list.scrollHeight - list.scrollTop - list.clientHeight > 80;
                  followLatestRef.current = !away;
                  setAwayFromLatest(away);
                }}
                className="messaging-inbox__messages min-h-0 flex-1 overflow-y-auto p-3 sm:p-4"
              >
                {markReadError ? (
                  <div className="mx-auto mb-2 flex max-w-3xl items-center justify-between gap-2 rounded-md border border-destructive/40 p-2 text-sm" role="alert">
                    <p className="text-destructive">{markReadError}</p>
                    <Button type="button" variant="outline" disabled={markingRead} onClick={() => void attemptMarkThreadRead()}>
                      Tentar marcar como lida
                    </Button>
                  </div>
                ) : null}
                {threadPending ? (
                  <div className="flex justify-center p-8">
                    <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                  </div>
                ) : threadError && visibleMessages.length === 0 ? (
                  <div className="mx-auto max-w-sm py-12 text-center text-sm">
                    <p className="text-destructive" role="alert">{threadError}</p>
                    <Button
                      type="button"
                      variant="outline"
                      className="mt-3 min-h-11"
                      onClick={() => setThreadReloadNonce((nonce) => nonce + 1)}
                    >
                      Tentar novamente
                    </Button>
                  </div>
                ) : visibleMessages.length === 0 ? (
                  <div className="mx-auto max-w-sm py-12 text-center text-sm text-muted-foreground">
                    Inicie a conversa. Não compartilhe senhas, códigos de
                    autenticação ou dados financeiros sensíveis.
                  </div>
                ) : (
                  <div className="mx-auto flex max-w-3xl flex-col gap-2">
                    {messageCursor || olderMessagesError ? (
                      <div className="flex flex-col items-center gap-2 pb-2">
                        {olderMessagesError ? (
                          <p className="text-center text-sm text-destructive" role="alert">
                            {olderMessagesError}
                          </p>
                        ) : null}
                        {messageCursor ? (
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() => void loadOlderMessages()}
                            disabled={loadingOlderMessages}
                          >
                            {loadingOlderMessages ? (
                              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                            ) : null}
                            {olderMessagesError ? "Tentar carregar mensagens anteriores" : "Carregar mensagens anteriores"}
                          </Button>
                        ) : null}
                      </div>
                    ) : null}
                    {visibleMessages.map((message) => {
                      const own = message.senderProfileId === activeProfile.id;
                      return (
                        <div
                          key={message.id}
                          className={cn(
                            "flex",
                            own ? "justify-end" : "justify-start",
                          )}
                        >
                          <div
                            className={cn(
                              "max-w-[82%] rounded-2xl px-3 py-2 text-sm",
                              own
                                ? "bg-primary/10 text-foreground"
                                : "bg-muted",
                            )}
                          >
                            <p className="whitespace-pre-wrap break-words">
                              {message.isRemoved
                                ? "Mensagem removida"
                                : message.body}
                            </p>
                            <p className="mt-1 text-[0.65rem] text-muted-foreground">
                              {formatTimestamp(message.createdAt)}
                            </p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {awayFromLatest ? (
                <div className="flex shrink-0 justify-center border-t bg-card px-3 py-1">
                  <Button type="button" variant="ghost" onClick={showLatestMessages}>Ir para mensagens recentes</Button>
                </div>
              ) : null}

              <form
                onSubmit={handleSend}
                className="border-t bg-background p-3 sm:p-4"
              >
                {sendError ? (
                  <p className="mb-2 text-xs text-destructive" role="alert">
                    {sendError}
                  </p>
                ) : null}
                {sendUnavailableReason ? (
                  <p role="status" className="mb-2 text-sm text-muted-foreground">
                    {sendUnavailableReason}
                  </p>
                ) : null}
                <div className="mx-auto flex max-w-3xl items-end gap-2">
                  <textarea
                    value={draft}
                    onChange={(event) => setDraft(event.target.value)}
                    placeholder="Escreva uma mensagem"
                    rows={2}
                    className="messaging-inbox__draft"
                    maxLength={4000}
                    disabled={
                      sending || threadPending ||
                      Boolean(sendUnavailableReason)
                    }
                    aria-label="Mensagem"
                  />
                  <Button
                    type="submit"
                    size="icon"
                    disabled={
                      sending || threadPending ||
                      !draft.trim() ||
                      Boolean(sendUnavailableReason)
                    }
                    aria-label="Enviar mensagem"
                  >
                    {sending ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Send className="h-4 w-4" />
                    )}
                  </Button>
                </div>
                <p className="mx-auto mt-2 max-w-3xl text-xs text-muted-foreground">Mensagens de texto · anexos ainda não disponíveis.</p>
              </form>
            </>
          )}
        </section>
      </div>
    </main>
  );
}
