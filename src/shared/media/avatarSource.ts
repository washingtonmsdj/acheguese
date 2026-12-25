import { PUBLIC_SUPABASE_CONFIG } from "@/shared/config/publicSupabase";
import {
  MEDIA_ASSET_BUCKET,
  MEDIA_ASSET_REFERENCE_PREFIX,
  normalizeMediaAssetReference,
  resolveMediaAssetReference,
} from "@/shared/media/mediaAssetReference";

/**
 * SSOT de renderização de avatar/identidade visual.
 *
 * `avatar_url` (e equivalentes: `avatarUrl`, `other_user_avatar`,
 * `reviewer_avatar`, logo exibida no slot de avatar) é dado persistido e
 * portanto não-confiável: só renderiza referência canônica do broker
 * `media-assets` com preset de identidade. URL externa arbitrária,
 * `data:`/`blob:` vindos do banco e referência de outro preset (ex.:
 * `post_image`) NÃO renderizam — o consumidor cai no fallback de iniciais.
 *
 * Aceitos:
 * - `storage://media-assets/<owner>/<preset>/v<n>/<asset>.jpg`
 * - a mesma referência já resolvida na origem pública configurada
 *   (mappers que pré-resolvem; idempotente)
 * - caminho relativo de código (`/placeholder.svg`, fixtures), nunca `//`
 */
export const AVATAR_MEDIA_PRESETS = [
  "user_avatar",
  "business_logo",
  "professional_logo",
] as const;

const ENCODED_PATH_SEPARATOR_REGEX = /%(?:25)*(?:2f|5c)/i;

function isCodeOwnedRelativeSource(value: string): boolean {
  if (!value.startsWith("/") || value.startsWith("//")) return false;
  const pathname = value.split(/[?#]/, 1)[0] ?? value;
  return !pathname.includes("\\") && !ENCODED_PATH_SEPARATOR_REGEX.test(pathname);
}

export function resolveAvatarSource(
  value: string | null | undefined,
  storageOrigin: string = PUBLIC_SUPABASE_CONFIG.url,
): string | null {
  const input = value?.trim();
  if (!input) return null;

  const reference = normalizeMediaAssetReference(input, [
    ...AVATAR_MEDIA_PRESETS,
  ]);
  if (reference) return resolveMediaAssetReference(reference, storageOrigin);

  // Forma pré-resolvida: só a origem pública configurada + caminho canônico
  // do bucket. Qualquer outra origem é externa não-confiável.
  const publicPrefix =
    `${storageOrigin.replace(/\/+$/, "")}` +
    `/storage/v1/object/public/${MEDIA_ASSET_BUCKET}/`;
  if (input.startsWith(publicPrefix)) {
    const asReference =
      MEDIA_ASSET_REFERENCE_PREFIX + input.slice(publicPrefix.length);
    const normalized = normalizeMediaAssetReference(asReference, [
      ...AVATAR_MEDIA_PRESETS,
    ]);
    if (normalized) {
      return resolveMediaAssetReference(normalized, storageOrigin);
    }
    return null;
  }

  if (isCodeOwnedRelativeSource(input)) return input;
  return null;
}
