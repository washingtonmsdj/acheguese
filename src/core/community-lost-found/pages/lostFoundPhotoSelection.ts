import { MEDIA_IMAGE_SOURCE_MIME_TYPES } from "@/core/media/config/mediaPresets";

export type LostFoundPhotoVerdict =
  | { ok: true }
  | { ok: false; reason: "type" | "size" };

/**
 * Julga a foto na seleção, com a mesma SSOT de MIME do uploader
 * (`MEDIA_IMAGE_SOURCE_MIME_TYPES`): o atributo `accept` é só dica do
 * seletor — sem este julgamento, arquivo fora do conjunto só falhava
 * no upload, depois do formulário inteiro preenchido.
 */
export function judgeLostFoundPhoto(
  file: { type: string; size: number },
  maxBytes: number,
): LostFoundPhotoVerdict {
  if (
    !(MEDIA_IMAGE_SOURCE_MIME_TYPES as readonly string[]).includes(file.type)
  ) {
    return { ok: false, reason: "type" };
  }
  if (!Number.isFinite(file.size) || file.size <= 0 || file.size > maxBytes) {
    return { ok: false, reason: "size" };
  }
  return { ok: true };
}

/**
 * Guarda do preview assíncrono: cada seleção válida emite um token e
 * só o token mais recente pode gravar o preview. Sem isso, a leitura
 * tardia da foto anterior sobrescrevia o preview da atual — a tela
 * mostrava uma foto e o submit enviava outra.
 */
export function createLatestPhotoPreviewGuard() {
  let latest = 0;
  return {
    next: () => ++latest,
    isCurrent: (token: number) => token === latest,
  };
}
