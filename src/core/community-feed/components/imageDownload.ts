import { resolveSafeImageUrl } from "@/shared/utils/urlSafety";

/** Mesmo teto de mídia do app; download acima disso não é imagem do post. */
export const MAX_IMAGE_DOWNLOAD_BYTES = 10 * 1024 * 1024;
const IMAGE_DOWNLOAD_TIMEOUT_MS = 30_000;

// Alinhado a ALLOWED_IMAGE_DATA_MIME_TYPES (security.config): SVG/HTML
// nunca viram arquivo baixado, mesmo servidos de URL com cara de imagem.
const EXTENSION_BY_MIME: Readonly<Record<string, string>> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
  "image/avif": "avif",
  "image/bmp": "bmp",
  "image/x-icon": "ico",
  "image/vnd.microsoft.icon": "ico",
};

export interface ImageDownload {
  blob: Blob;
  extension: string;
}

/**
 * Baixa a imagem exibida sem confiar na URL de origem: esquema/caminho
 * validados pela barreira de imagem, sem credenciais, sem seguir redirect
 * para outra origem, só corpo image/* dentro do teto. Qualquer desvio
 * devolve null (fail-closed) em vez de baixar página de erro/script.
 */
export async function fetchImageDownload(
  rawUrl: string,
  fetchImpl: typeof fetch = fetch,
): Promise<ImageDownload | null> {
  const safeUrl = resolveSafeImageUrl(rawUrl, { context: "image-download" });
  if (!safeUrl) return null;

  const response = await fetchImpl(safeUrl, {
    credentials: "omit",
    redirect: "error",
    signal: AbortSignal.timeout(IMAGE_DOWNLOAD_TIMEOUT_MS),
  });
  if (!response.ok || !response.body) {
    await response.body?.cancel().catch(() => undefined);
    return null;
  }

  const mime = (response.headers.get("content-type") ?? "")
    .split(";", 1)[0]
    .trim()
    .toLowerCase();
  const extension = EXTENSION_BY_MIME[mime];
  if (!extension) {
    await response.body.cancel().catch(() => undefined);
    return null;
  }

  const declared = Number(response.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > MAX_IMAGE_DOWNLOAD_BYTES) {
    await response.body.cancel().catch(() => undefined);
    return null;
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_IMAGE_DOWNLOAD_BYTES) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    chunks.push(value);
  }

  return {
    blob: new Blob(chunks as BlobPart[], { type: mime }),
    extension,
  };
}
