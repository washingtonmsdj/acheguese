import { resolveMediaAssetSource } from "@/core/media/references/mediaAssetReference";

export type PublicLocationVisibility = "hidden" | "city_only" | "district";

/**
 * Visibilidade efetiva do perfil, espelhando a fronteira pública do
 * servidor: a view `public_profiles` expõe o perfil quando
 * `COALESCE(is_public, true) = true`, ou seja, `null` (nunca escolhido)
 * já é público hoje. O cliente não decide se perfil nasce público ou
 * privado — apenas exibe a verdade atual em vez de mostrar "privado"
 * para um perfil alcançável em /u/:username. Mudar o nascimento é
 * decisão de produto + migration no servidor.
 */
export function isEffectivelyPublicProfile(
  isPublic: boolean | null | undefined,
): boolean {
  return isPublic !== false;
}

/**
 * Localização pública só existe com escolha explícita: a projeção do
 * servidor retorna cidade/bairro apenas para `city_only`/`district`.
 * Ausente ou inválido é `hidden` (fail-closed), nunca `city_only`.
 */
export function resolvePublicLocationVisibility(
  value: string | null | undefined,
): PublicLocationVisibility {
  return value === "city_only" || value === "district" ? value : "hidden";
}

/**
 * Avatar só de fonte segura SSOT: referência canônica `media-assets`
 * (upload do próprio perfil). URL externa arbitrária gravada em
 * `avatar_url` não é carregada — sem tracking de terceiros nem
 * conteúdo fora do broker de mídia; cai para as iniciais.
 */
export function resolveSafeProfileAvatarUrl(
  avatarUrl: string | null | undefined,
): string | undefined {
  return (
    resolveMediaAssetSource(avatarUrl, [
      "user_avatar",
      "business_logo",
      "professional_logo",
    ]) ?? undefined
  );
}
