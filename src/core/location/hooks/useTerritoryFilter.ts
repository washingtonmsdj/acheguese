/**
 * useTerritoryFilter
 *
 * Camada central de resolucao do filtro territorial ativo.
 *
 * Resolve o TerritoryFilter correto a partir do LocationContextStore
 * e, quando disponivel, do contexto de rota territorial (TerritorialLayout).
 *
 * Regras:
 *   - group resolvido na rota -> scope: 'group', location_ids = membros com rollout ativo
 *   - location resolvida na rota ou no store -> scope: 'location', location_id
 *   - nenhum territorio resolvido -> scope: 'none'
 *   - NUNCA retorna arrays vazios como filtro valido
 *   - NUNCA faz fallback silencioso para outra localidade
 *
 * Uso basico (fora de rota territorial - usa store):
 *   const filter = useTerritoryFilter();
 *
 * Uso em rota territorial (passa o resolved do TerritorialLayout):
 *   const { resolved } = useTerritorialContext();
 *   const filter = useTerritoryFilter(resolved);
 *
 * Uso em rota territorial com rollout filtrado (grupo):
 *   const filter = useTerritoryFilter(resolved, activeMemberIds);
 *   // activeMemberIds vem de useGroupAvailability().active_member_ids
 *
 * Aplicacao nas queries:
 *   filter.scope === 'location' -> .eq('location_id', filter.location_id)
 *   filter.scope === 'group'    -> .in('location_id', filter.location_ids)
 *   filter.scope === 'none'     -> nao executar query
 */

import { useMemo } from "react";

import type { ResolvedTerritory } from "@/core/routing/hooks/useResolveTerritoryFromUrl";

import type { TerritoryFilter } from "../types";
import { useActiveTerritory } from "./useActiveTerritory";
import { useLocationContext } from "./useLocationContext";
import { useUserTerritory } from "./useUserTerritory";

/**
 * Fail-closed na fronteira do produtor: id ausente/vazio/só espaços nunca
 * vira filtro "pronto" (o aplicador SSOT rejeita esse filtro; aqui ele
 * viraria query habilitada para território nenhum/errado). Território
 * explícito corrompido resolve para `scope: 'none'` — nunca cai em
 * silêncio para casa/store, que é outro território.
 */
function normalizeLocationId(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/** Qualquer membro inválido invalida o grupo inteiro (nunca estreita em silêncio). */
function normalizeLocationIds(values: unknown): string[] | null {
  if (!Array.isArray(values) || values.length === 0) return null;
  const ids: string[] = [];
  for (const value of values) {
    const id = normalizeLocationId(value);
    if (id === null) return null;
    if (!ids.includes(id)) ids.push(id);
  }
  return ids;
}

function locationFilter(value: unknown): TerritoryFilter {
  const locationId = normalizeLocationId(value);
  return locationId === null
    ? { scope: "none" }
    : { scope: "location", location_id: locationId };
}

/**
 * Hook principal - resolve o filtro territorial ativo.
 *
 * Regra atual:
 * 1. Grupo territorial explicito na rota
 * 2. Localizacao explicita na rota
 * 3. Modo bairro do usuario
 * 4. Modo cidade do usuario
 * 5. Store de contexto (fallback)
 *
 * Em superficies publicas, a URL territorial explicita sempre vence.
 *
 * @param routeResolved - Territorio resolvido pela rota (opcional).
 * @param activeMemberIds - IDs dos membros com rollout ativo (opcional).
 *   Quando passado em contexto de grupo, restringe o filtro apenas aos membros ativos.
 *   Vem de useGroupAvailability().active_member_ids.
 *   Se vazio e routeResolved e group -> scope: 'none' (nenhum membro ativo).
 */
export function useTerritoryFilter(
  routeResolved?: ResolvedTerritory | null,
  activeMemberIds?: string[],
): TerritoryFilter {
  const { activeTerritory } = useLocationContext();
  const { territoryMode } = useActiveTerritory();
  const { hasHome, homeDistrict, homeCity } = useUserTerritory();

  return useMemo((): TerritoryFilter => {
    if (routeResolved != null) {
      if (routeResolved.kind === "group") {
        const rawIds =
          activeMemberIds !== undefined
            ? activeMemberIds
            : Array.isArray(routeResolved.group?.members)
              ? routeResolved.group.members.map((member) => member?.id)
              : null;
        const ids = normalizeLocationIds(rawIds);
        return ids === null
          ? { scope: "none" }
          : { scope: "group", location_ids: ids };
      }

      if (routeResolved.kind === "location") {
        return locationFilter(routeResolved.location?.id);
      }

      // Rota explícita malformada: não trocar de território em silêncio.
      return { scope: "none" };
    }

    if (hasHome && territoryMode === "bairro" && homeDistrict) {
      return locationFilter(homeDistrict.id);
    }

    if (hasHome && territoryMode === "cidade" && homeCity) {
      return locationFilter(homeCity.id);
    }

    if (activeTerritory?.type === "location") {
      return locationFilter(activeTerritory.location?.id);
    }

    return { scope: "none" };
  }, [
    activeMemberIds,
    activeTerritory,
    hasHome,
    homeCity,
    homeDistrict,
    routeResolved,
    territoryMode,
  ]);
}

/**
 * Retorna true se o filtro esta pronto para ser usado em queries.
 * Usar como `enabled` no TanStack Query.
 */
export function isTerritoryFilterReady(filter: TerritoryFilter): boolean {
  if (!filter || typeof filter !== "object") return false;
  if (filter.scope === "location") {
    return normalizeLocationId(filter.location_id) !== null;
  }
  if (filter.scope === "group") {
    return normalizeLocationIds(filter.location_ids) !== null;
  }
  return false;
}

/**
 * Retorna uma chave estavel para uso em queryKey do TanStack Query.
 * Garante invalidacao correta ao trocar de territorio.
 * Codificação JSON: `["a,b"]` e `["a","b"]` nunca colidem na mesma
 * chave (cache de um território servido para outro), e filtro inválido
 * nunca colide com `none` nem com um filtro válido.
 */
export function territoryFilterKey(filter: TerritoryFilter): string {
  if (filter?.scope === "location") {
    const locationId = normalizeLocationId(filter.location_id);
    if (locationId !== null) return `loc:${JSON.stringify(locationId)}`;
  } else if (filter?.scope === "group") {
    const ids = normalizeLocationIds(filter.location_ids);
    if (ids !== null) return `grp:${JSON.stringify(ids.slice().sort())}`;
  } else if (filter?.scope === "none") {
    return "none";
  }
  let raw: string;
  try {
    raw = JSON.stringify(filter) ?? String(filter);
  } catch {
    raw = String(filter);
  }
  return `invalid:${raw}`;
}
