/**
 * Registro efêmero do post recém-publicado.
 *
 * Fluxo:
 *  - `CreatePostModal` chama `emitNewPost(id)` após publicar com sucesso.
 *  - `CommunityFeed` usa `subscribeNewPost` para receber o ID mais recente,
 *    dar scroll até o card correspondente e aplicar um destaque temporário.
 *
 * Também espelha em `sessionStorage` para funcionar quando a publicação
 * acontece em outra rota (ex.: `/novo-post` → volta para `/:state/:city/:territory/comunidade/feed`).
 * A pendência só existe quando nenhum feed montado recebeu o aviso em
 * memória (senão remontar o feed destacaria/rolaria de novo) e expira em
 * `NEW_POST_HIGHLIGHT_TTL_MS`: voltar ao feed muito depois — inclusive
 * após trocar de conta na mesma aba — não sequestra a rolagem para um
 * post que já não é "recém-publicado".
 */

const STORAGE_KEY = "community:highlight-post-id";

export const NEW_POST_HIGHLIGHT_TTL_MS = 5 * 60_000;

type Listener = (postId: string) => void;
const listeners = new Set<Listener>();

interface PendingNewPost {
  postId: string;
  emittedAt: number;
}

function clearPending(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // no-op
  }
}

function readPending(): PendingNewPost | null {
  if (typeof window === "undefined") return null;
  let raw: string | null;
  try {
    raw = window.sessionStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;

  try {
    const parsed: unknown = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed === "object" &&
      typeof (parsed as PendingNewPost).postId === "string" &&
      (parsed as PendingNewPost).postId.length > 0 &&
      typeof (parsed as PendingNewPost).emittedAt === "number" &&
      Number.isFinite((parsed as PendingNewPost).emittedAt)
    ) {
      return parsed as PendingNewPost;
    }
  } catch {
    // Valor legado/corrompido: descartado, nunca destacado.
  }
  return null;
}

export function emitNewPost(postId: string): void {
  if (!postId) return;

  let delivered = 0;
  listeners.forEach((fn) => {
    try {
      fn(postId);
      delivered += 1;
    } catch {
      // Ouvinte que falhou não conta como entrega: a pendência abaixo
      // ainda permite destacar ao montar o feed.
    }
  });

  if (delivered > 0) {
    // Já destacado em memória; nenhuma pendência pode sobrar (nem uma
    // anterior, superada por esta publicação) para remontar o feed.
    clearPending();
    return;
  }

  if (typeof window !== "undefined") {
    try {
      const pending: PendingNewPost = { postId, emittedAt: Date.now() };
      window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(pending));
    } catch {
      // no-op
    }
  }
}

export function consumePendingNewPost(): string | null {
  const pending = readPending();
  clearPending();
  if (!pending) return null;

  const ageMs = Date.now() - pending.emittedAt;
  if (ageMs < 0 || ageMs > NEW_POST_HIGHLIGHT_TTL_MS) return null;
  return pending.postId;
}

export function subscribeNewPost(fn: Listener): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
