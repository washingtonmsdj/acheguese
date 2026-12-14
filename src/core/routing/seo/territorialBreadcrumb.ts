/**
 * Breadcrumb territorial (JSON-LD) — função pura, fora do componente
 * TerritorialSEO (react-refresh/only-export-components).
 */
import { getTerritorialModuleLabel } from './buildTerritorialMetadata';
import type { ResolvedTerritory } from '../hooks/useResolveTerritoryFromUrl';
import type { ModuleSlug } from '../utils/territoryUrls';
import { getPublicAppOrigin } from '@/shared/config/publicAppOrigin';

const PT_CONNECTORS = new Set(['de', 'da', 'do', 'das', 'dos', 'e']);

/** Humaniza slug mantendo conectores PT em minúscula ("nordeste-de-amaralina"). */
function humanizeSlug(slug: string): string {
  return slug
    .split('-')
    .filter(Boolean)
    .map((word, index) =>
      index > 0 && PT_CONNECTORS.has(word)
        ? word
        : word.charAt(0).toUpperCase() + word.slice(1),
    )
    .join(' ');
}

/**
 * BreadcrumbList com nomes reais: cidade e território vêm do território
 * resolvido, o módulo do rótulo SSOT e o prefixo de estado ("/ba") é só
 * roteamento — não é página e não vira item. Segmentos abaixo do módulo
 * (ex.: "feed") são humanizados.
 */
export function buildTerritorialBreadcrumbItems(
  resolved: NonNullable<ResolvedTerritory>,
  canonicalUrl: string,
  module: ModuleSlug | null,
) {
  const origin = getPublicAppOrigin();
  const pathParts = canonicalUrl.split('/').filter(Boolean);
  const territoryName =
    resolved.kind === 'location' ? resolved.location.name : resolved.group.name;
  const firstGroupMember =
    resolved.kind === 'group' ? resolved.group.members.at(0) : null;
  const cityName =
    resolved.kind === 'location'
      ? ((resolved.location.metadata?.city_name as string) ?? resolved.location.name)
      : ((firstGroupMember?.metadata?.city_name as string) ?? firstGroupMember?.name);

  const nameForPart = (part: string, index: number): string => {
    if (index === 1 && cityName) return cityName;
    if (index === 2) return territoryName;
    if (index === 3 && module) return getTerritorialModuleLabel(module);
    return humanizeSlug(part);
  };

  return pathParts
    .slice(1) // descarta o prefixo de estado
    .map((part, offset) => {
      const index = offset + 1;
      return {
        '@type': 'ListItem',
        position: offset + 1,
        name: nameForPart(part, index),
        item: `${origin}/${pathParts.slice(0, index + 1).join('/')}`,
      };
    });
}
