/**
 * useSelectorTerritories
 *
 * Read-model de UI para os territórios exibidos no seletor principal.
 * Compõe os owners canônicos de Location + Territorial sem recriar
 * persistência ou autoridade paralela.
 *
 * Fail-closed: território só aparece com identidade e caminho público
 * comprovados. Grupo sem cidade-âncora resolvível, slug/caminho inválido
 * ou duplicado conflitante é excluído — nunca ganha caminho inventado.
 * Payload estruturalmente inválido é erro, não seletor vazio.
 */

import { useQuery } from '@tanstack/react-query';
import { createLocationRepository } from '@/core/location/repositories/createLocationRepository';
import { territorialGroupService } from '@/core/territorial';
import { LocationStatus, LocationType, type Location } from '@/core/location/types';
import {
  isTerritoryPubliclyNavigable,
  isTerritorySelectorActive,
} from '@/core/routing/utils/territoryVisibility';
import { isValidSlug } from '@/shared/validation/validators/common.validators';

export interface SelectorTerritory {
  kind: 'location' | 'group';
  id: string;
  slug: string;
  name: string;
  path: string;
  description?: string;
  type?: LocationType;
}

type GroupRow = Awaited<
  ReturnType<typeof territorialGroupService.listAllGroups>
>[number];

function assertRows<T>(value: unknown, source: string): T[] {
  if (!Array.isArray(value)) {
    throw new Error(`Territórios do seletor: resposta inválida de ${source}.`);
  }
  for (const row of value) {
    if (!row || typeof row !== 'object') {
      throw new Error(`Territórios do seletor: resposta inválida de ${source}.`);
    }
  }
  return value as T[];
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

/**
 * Caminho público canônico (`/<uf>/...`) a partir do `geographic_path`,
 * ou `null` se não comprovado: UF de 2 letras, segmentos slug válidos,
 * último segmento igual ao slug e profundidade compatível com o tipo.
 */
function publicPath(location: Location): string | null {
  if (!isValidSlug(location.slug) || !isNonEmptyString(location.name)) {
    return null;
  }
  const raw = location.geographic_path;
  if (typeof raw !== 'string' || /[\s\\?#%]/.test(raw)) return null;

  const segments = raw.split('/').filter(Boolean);
  const body = segments[0] === 'br' ? segments.slice(1) : segments;
  const [uf, ...rest] = body;
  if (!uf || !/^[a-z]{2}$/.test(uf) || rest.length === 0) return null;
  if (!rest.every((segment) => isValidSlug(segment))) return null;
  if (rest[rest.length - 1] !== location.slug) return null;
  if (location.type === LocationType.CITY && rest.length !== 1) return null;
  if (location.type !== LocationType.CITY && rest.length < 2) return null;

  return `/${body.join('/')}`;
}

/** Deduplica por id; duplicado com conteúdo divergente exclui o id. */
function dedupeById<T extends { id: unknown }>(rows: T[]): Map<string, T> {
  const byId = new Map<string, T>();
  const conflicted = new Set<string>();
  for (const row of rows) {
    if (!isNonEmptyString(row.id)) continue;
    const existing = byId.get(row.id);
    if (!existing) {
      byId.set(row.id, row);
    } else if (JSON.stringify(existing) !== JSON.stringify(row)) {
      conflicted.add(row.id);
    }
  }
  for (const id of conflicted) byId.delete(id);
  return byId;
}

async function listSelectorTerritories(): Promise<SelectorTerritory[]> {
  const locationRepository = createLocationRepository();
  // #305: leitura filtrada no servidor (só tipos do seletor, ativos,
  // projeção enxuta paginada) em vez de varrer a tabela inteira.
  // Fallback para findAll se a implementação não oferecer o método.
  const selectorTypes = [
    LocationType.CITY,
    LocationType.DISTRICT,
    LocationType.NEIGHBORHOOD,
  ];
  const [candidateRaw, groupsRaw] = await Promise.all([
    locationRepository.findActiveByTypes
      ? locationRepository.findActiveByTypes(selectorTypes)
      : locationRepository.findAll(),
    territorialGroupService.listAllGroups(),
  ]);
  const candidateLocations = assertRows<Location>(candidateRaw, 'locations');
  const allGroups = assertRows<GroupRow>(groupsRaw, 'territorial groups');

  // Cidades-âncora de grupo podem estar fora dos candidatos (ex.: inativa);
  // busca só as que faltam, por ID, sem carregar a árvore.
  const candidateIds = new Set(
    candidateLocations.map((location) => location.id).filter(isNonEmptyString),
  );
  const missingAnchorIds = [
    ...new Set(
      allGroups
        .map((group) => group.anchor_city_id)
        .filter((id) => isNonEmptyString(id) && !candidateIds.has(id)),
    ),
  ];
  const anchorLocations =
    missingAnchorIds.length > 0 && locationRepository.findByIds
      ? assertRows<Location>(
          await locationRepository.findByIds(missingAnchorIds),
          'anchor locations',
        )
      : [];
  const locationById = dedupeById([...candidateLocations, ...anchorLocations]);

  const locationResults: SelectorTerritory[] = [...locationById.values()]
    .filter(
      (location) =>
        location.status === LocationStatus.ACTIVE &&
        (location.type === LocationType.CITY ||
          location.type === LocationType.DISTRICT ||
          location.type === LocationType.NEIGHBORHOOD) &&
        isTerritorySelectorActive(location.metadata) &&
        isTerritoryPubliclyNavigable(location.metadata),
    )
    .flatMap((location) => {
      const path = publicPath(location);
      if (!path) return [];
      return [
        {
          kind: 'location' as const,
          id: location.id,
          slug: location.slug,
          name: location.name,
          path,
          description:
            location.type === LocationType.CITY
              ? 'Cidade'
              : isNonEmptyString(location.full_name)
                ? location.full_name
                : location.name,
          type: location.type,
        },
      ];
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  const groupResults: SelectorTerritory[] = [...dedupeById(allGroups).values()]
    .filter(
      (group) =>
        group.status === 'active' &&
        isTerritorySelectorActive(group.metadata) &&
        isTerritoryPubliclyNavigable(group.metadata),
    )
    .flatMap((group) => {
      // Grupo é sempre ancorado numa cidade oficial: sem âncora comprovada
      // (existe, é cidade, caminho válido) ele não entra no seletor.
      if (!isValidSlug(group.slug) || !isNonEmptyString(group.name)) return [];
      const anchorCity = isNonEmptyString(group.anchor_city_id)
        ? locationById.get(group.anchor_city_id)
        : undefined;
      if (!anchorCity || anchorCity.type !== LocationType.CITY) return [];
      const anchorPath = publicPath(anchorCity);
      if (!anchorPath) return [];
      return [
        {
          kind: 'group' as const,
          id: group.id,
          slug: group.slug,
          name: group.name,
          path: `${anchorPath}/${group.slug}`,
          description: isNonEmptyString(group.description)
            ? group.description
            : 'Grupo territorial',
        },
      ];
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  return [...locationResults, ...groupResults];
}

export function useSelectorTerritories() {
  return useQuery<SelectorTerritory[]>({
    queryKey: ['selector-territories'],
    queryFn: listSelectorTerritories,
    staleTime: 5 * 60 * 1000,
  });
}
