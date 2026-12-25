import { supabase } from "@/integrations/supabase";
import { isValidUUID } from "@/shared/utils/validation";

/**
 * Leituras de identidade/permissao da empresa (SSOT, onda 18 Empresas B).
 *
 * Traduz `profiles.id` <-> `business_data.id` e le estado do proprio
 * registro (contagem de favoritos, permissao de publicar vagas) para
 * consumidores fora de `core/business` (favoritos, vagas). Nao e vitrine
 * publica: nenhum filtro de `status`/`business_role` aqui, de proposito —
 * a semantica e a mesma dos bypasses classe B que esta fonte substitui
 * (classificacao onda 17). Visibilidade publica segue na view
 * `public_business_search` / `getBusinessDataIdByProfileId` (que filtra
 * papel standalone|branch); nao confundir os dois resolvedores.
 *
 * Erro propaga em todas: falha de consulta nao equivale a empresa
 * ausente nem a contagem zero. Ausencia confirmada e `null`/`[]`/`0`
 * conforme o contrato de cada funcao (preservado dos chamadores).
 */

export async function resolveBusinessDataIdFromProfileId(
  businessProfileId: string,
): Promise<string | null> {
  if (!isValidUUID(businessProfileId)) return null;

  const { data, error } = await supabase
    .from("business_data")
    .select("id")
    .eq("profile_id", businessProfileId)
    .maybeSingle();

  if (error) throw error;
  return typeof data?.id === "string" ? data.id : null;
}

export async function resolveBusinessProfileIdsFromDataIds(
  businessDataIds: string[],
): Promise<string[]> {
  const validIds = businessDataIds.filter((businessId) =>
    isValidUUID(businessId),
  );
  if (validIds.length === 0) return [];

  // Teto por consulta `.in()` (onda 286): lotes sequenciais de ate 100;
  // erro em qualquer lote propaga, nunca projecao parcial. Ordem e
  // duplicatas da entrada sao contrato (onda 18) e sao preservadas.
  const profileIdByBusinessDataId = new Map<string, string>();
  for (let start = 0; start < validIds.length; start += 100) {
    const chunk = validIds.slice(start, start + 100);
    const { data: businesses, error } = await supabase
      .from("business_data")
      .select("id, profile_id")
      .in("id", chunk);

    if (error) throw error;

    for (const row of businesses ?? []) {
      if (isValidUUID(row.id) && isValidUUID(row.profile_id)) {
        profileIdByBusinessDataId.set(row.id, row.profile_id);
      }
    }
  }

  // Ordem e duplicatas da entrada preservadas; ausente/invalido sai.
  return validIds
    .map((businessDataId) => profileIdByBusinessDataId.get(businessDataId))
    .filter((profileId): profileId is string => Boolean(profileId));
}

export async function getBusinessFavoritesCountByDataId(
  businessDataId: string,
): Promise<number> {
  if (!isValidUUID(businessDataId)) return 0;

  const { data, error } = await supabase
    .from("business_data")
    .select("favorites_count")
    .eq("id", businessDataId)
    .maybeSingle();

  if (error) throw error;
  return data?.favorites_count ?? 0;
}

export interface BusinessJobPostingState {
  businessDataId: string;
  businessName: string | null;
  status: string | null;
  canPostVagas: boolean | null;
}

/**
 * Estado da empresa do perfil para a regra de publicar vagas.
 * A regra de permissao (quem pode, mensagens) e de quem pergunta
 * (vagas); aqui so a leitura tipada do registro do dono. Sem validacao
 * de formato do profileId: preserva o chamador original (id invalido
 * simplesmente nao encontra registro).
 */
export async function getBusinessJobPostingStateByProfileId(
  profileId: string,
): Promise<BusinessJobPostingState | null> {
  const { data, error } = await supabase
    .from("business_data")
    .select("id, business_name, status, can_post_vagas")
    .eq("profile_id", profileId)
    .maybeSingle();

  if (error) throw error;
  if (!data) return null;

  return {
    businessDataId: data.id,
    businessName: data.business_name ?? null,
    status: data.status ?? null,
    canPostVagas: data.can_post_vagas ?? null,
  };
}
