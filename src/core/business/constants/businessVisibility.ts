import type { BusinessRole } from "../types/Business";

/**
 * SSOT da visibilidade pública de Business.
 *
 * A presença de uma linha em `public_business_search` prova apenas
 * `status = 'active'`: o sync (`private.sync_public_business_search_row`),
 * o CHECK da tabela e a policy RLS só filtram status. Linhas `brand_hub`
 * ativas também são projetadas no read model.
 *
 * Quem decide se uma empresa pode aparecer numa superfície pública
 * (vitrine, mapa, similares, URL canônica) é este conjunto de papéis.
 * `brand_hub` é o hub de marca da rede, não um estabelecimento: não tem
 * URL pública (`BusinessUrlService` o rejeita) e não pode virar pin/card.
 *
 * Toda leitura pública de `public_business_search` deve filtrar
 * `.in("business_role", [...PUBLIC_BUSINESS_ROLES])` a partir daqui, em
 * vez de repetir o literal. A autoridade definitiva deveria migrar para
 * o sync do read model (não projetar `brand_hub`), o que exige migration
 * atrás do #660; até lá este é o ponto único no cliente.
 */
export const PUBLIC_BUSINESS_ROLES = ["standalone", "branch"] as const;

/**
 * Status que projeta uma empresa no read model `public_business_search`.
 *
 * A autoridade é o servidor: o sync
 * (`private.sync_public_business_search_row`) apaga a linha quando
 * `status <> 'active'`, o CHECK da tabela só aceita `'active'` e a policy
 * RLS de leitura repete `status = 'active'` (migration
 * `20260826003019`). Presença no read model, portanto, já prova este
 * status — um `.eq("status", PUBLIC_BUSINESS_STATUS)` sobre
 * `public_business_search` é defesa em profundidade, não uma segunda
 * regra. Sobre `business_data` (tabela privada, sem essa garantia) o
 * mesmo filtro é a regra de visibilidade em si.
 *
 * Leitores públicos não devem repetir o literal `'active'`: se a regra
 * de projeção mudar, muda aqui e na migration do sync, num lugar só.
 * Não confundir com status de outros domínios (ex.:
 * `gastronomy_profiles.status`), que têm enum próprio.
 */
export const PUBLIC_BUSINESS_STATUS = "active" as const;

export type PublicBusinessRole = (typeof PUBLIC_BUSINESS_ROLES)[number];

export function isPublicBusinessRole(
  role: BusinessRole | string | null | undefined,
): role is PublicBusinessRole {
  return (
    role !== null &&
    role !== undefined &&
    (PUBLIC_BUSINESS_ROLES as readonly string[]).includes(role)
  );
}
