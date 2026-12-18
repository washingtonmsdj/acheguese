/**
 * Utilitário SSOT para compartilhamento de posts.
 *
 * Regras:
 * - Sempre gera URL absoluta.
 * - Preserva o contexto territorial da comunidade quando o usuário está em
 *   `/:state/:city/:territory/comunidade/...`.
 * - Fora de Community, exige um `basePath` explícito; não inventa alias nem
 *   redireciona para uma rota comunitária sem território.
 * - O parâmetro canônico é `?post=<id>` (consumido por `useComunidadePage`
 *   para abrir o `PostDetailModal`).
 */

import { APP_MODULE_SLUGS, getAppModuleSlugFromPath } from "@/shared/config/moduleSlugs";
import { logger } from "@/shared/utils/logger";
import { toast } from "sonner";

export interface BuildPostShareUrlOptions {
  /** Sobrescreve o pathname base (ex.: quando compartilhando de fora do browser). */
  basePath?: string;
}

/**
 * Constrói uma URL canônica e absoluta para o post.
 * Ex.: `https://achegue.se/ba/salvador/nordeste-de-amaralina/comunidade?post=<id>`
 */
export function buildPostShareUrl(
  postId: string,
  options: BuildPostShareUrlOptions = {},
): string {
  if (!postId) return "";

  const isBrowser = typeof window !== "undefined";
  const origin = isBrowser ? window.location.origin : "";
  const currentPath = isBrowser ? window.location.pathname : "";

  const explicitBase = options.basePath?.trim();
  const currentIsCommunity =
    getAppModuleSlugFromPath(currentPath) === APP_MODULE_SLUGS.community;
  const basePath = explicitBase || (currentIsCommunity ? currentPath : "");

  if (!basePath) return "";

  const url = new URL(basePath, origin || "https://achegue.se");
  url.searchParams.set("post", postId);
  return url.toString();
}

export interface ShareLinkOptions {
  url: string;
  title?: string;
  text?: string;
  /** Toast de sucesso quando o link cai no clipboard. */
  copiedMessage?: string;
  /** Toast quando share/clipboard falham (cancelamento do usuário não avisa). */
  errorMessage?: string;
  /** Toast do fallback manual (sem Web Share nem clipboard). */
  manualCopyMessage?: string;
}

/**
 * Fluxo SSOT de compartilhamento de link:
 * 1. Web Share API (mobile / navegadores compatíveis).
 * 2. Fallback: copia o link para a área de transferência.
 * 3. Fallback final: exibe o link em um toast para cópia manual.
 *
 * Falha de share/clipboard avisa o usuário (erro nunca vira clique morto nem
 * sucesso falso); só o cancelamento do share nativo (AbortError) é silencioso.
 * Retorna `true` apenas quando o share/cópia realmente aconteceu.
 */
export async function shareLink(options: ShareLinkOptions): Promise<boolean> {
  const {
    url,
    title = "Post da Comunidade",
    text,
    copiedMessage = "Link do post copiado",
    errorMessage = "Não foi possível compartilhar o post",
    manualCopyMessage = "Copie o link do post",
  } = options;

  if (!url) {
    toast.error(errorMessage);
    return false;
  }

  const shareData: ShareData = { title, url, ...(text ? { text } : {}) };

  try {
    const canWebShare =
      typeof navigator !== "undefined" &&
      typeof navigator.share === "function" &&
      (typeof navigator.canShare !== "function" ||
        navigator.canShare(shareData));

    if (canWebShare) {
      await navigator.share(shareData);
      return true;
    }
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(url);
      toast.success(copiedMessage, { description: url });
      return true;
    }
    toast.info(manualCopyMessage, { description: url, duration: 8000 });
    return false;
  } catch (error) {
    const name = (error as Error)?.name;
    if (name === "AbortError") {
      // Usuário cancelou o share nativo — não é erro.
      return false;
    }
    logger.error("[shareLink] falha ao compartilhar", error);
    toast.error(errorMessage);
    return false;
  }
}

export interface SharePostOptions {
  postId: string;
  title?: string;
  text?: string;
  /** Callback opcional para registrar o share no backend. */
  onShared?: () => void | Promise<void>;
}

/** Compartilha o link canônico do post via `shareLink` (SSOT). */
export async function sharePost(options: SharePostOptions): Promise<boolean> {
  const { postId, title = "Post da Comunidade", text, onShared } = options;
  const url = buildPostShareUrl(postId);

  if (!url) {
    toast.error("Não foi possível gerar o link do post");
    return false;
  }

  const succeeded = await shareLink({ url, title, text });

  if (succeeded && onShared) {
    try {
      await onShared();
    } catch (error) {
      logger.warn("[sharePost] onShared falhou (não crítico)", error);
    }
  }

  return succeeded;
}
