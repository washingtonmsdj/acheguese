/**
 * TerritorialSEO
 *
 * Componente React que aplica os metadados SEO territoriais via react-helmet-async.
 * Usa buildTerritorialMetadata() como única fonte de verdade.
 *
 * Melhorias:
 * - Structured Data (JSON-LD) para LocalBusiness e Place
 * - Meta tags adicionais (geo, author, etc)
 * - Breadcrumb structured data
 *
 * Uso: renderizar dentro de TerritorialLayout, após o território estar resolvido.
 */

import { Helmet } from 'react-helmet-async';
import { useLocation } from 'react-router-dom';
import {
  buildTerritorialMetadata,
  getTerritorialModuleLabel,
} from './buildTerritorialMetadata';
import type { ResolvedTerritory } from '../hooks/useResolveTerritoryFromUrl';
import type { ModuleSlug } from '../utils/territoryUrls';
import { MODULE_SLUGS } from '../utils/territoryUrls';
import { resolveSeoPolicy } from './territorialSeoPolicy';
import { getPublicAppOrigin } from '@/shared/config/publicAppOrigin';

interface TerritorialSEOProps {
  resolved: ResolvedTerritory;
  /** URL base do território, ex: /ba/salvador/complexo-... */
  baseUrl: string;
}

/**
 * Extrai o módulo atual a partir do pathname.
 * /ba/salvador/complexo.../community -> 'community'
 * /ba/salvador/complexo-...          -> null (landing hub)
 */
function resolveCurrentModule(pathname: string, baseUrl: string): ModuleSlug | null {
  const suffix = pathname.replace(baseUrl, '').replace(/^\//, '');
  const segment = suffix.split('/').at(0);
  if (!segment) return null; // index = landing hub

  const known = Object.values(MODULE_SLUGS) as string[];
  return known.includes(segment) ? (segment as ModuleSlug) : null;
}

/** JSON-LD seguro dentro de <script>: escapa "<" como o SEO compartilhado. */
function serializeJsonLd(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c');
}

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

function finiteCoordinate(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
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

/**
 * Gera structured data (JSON-LD) para o território
 */
function generateStructuredData(
  resolved: ResolvedTerritory,
  canonicalUrl: string,
  module: ModuleSlug | null,
  indexable: boolean,
) {
  const baseUrl = getPublicAppOrigin();
  const firstGroupMember = resolved.kind === 'group' ? resolved.group.members.at(0) : null;

  // Place schema para território
  const placeSchema = {
    '@context': 'https://schema.org',
    '@type': 'Place',
    name: resolved.kind === 'location' ? resolved.location.name : resolved.group.name,
    description: resolved.kind === 'location'
      ? `Informações, serviços e comunidade de ${resolved.location.name}`
      : `Informações, serviços e comunidade do ${resolved.group.name}`,
    address: {
      '@type': 'PostalAddress',
      addressLocality: resolved.kind === 'location'
        ? (resolved.location.metadata?.city_name as string ?? resolved.location.name)
        : (firstGroupMember?.metadata?.city_name as string ?? firstGroupMember?.name),
      addressRegion: resolved.kind === 'location'
        ? (resolved.location.metadata?.state_code as string)
        : (firstGroupMember?.metadata?.state_code as string),
      addressCountry: 'BR',
    },
    geo: resolved.kind === 'location' &&
      finiteCoordinate(resolved.location.metadata?.latitude) &&
      finiteCoordinate(resolved.location.metadata?.longitude) ? {
      '@type': 'GeoCoordinates',
      latitude: resolved.location.metadata.latitude as number,
      longitude: resolved.location.metadata.longitude as number,
    } : undefined,
    url: `${baseUrl}${canonicalUrl}`,
  };

  // BreadcrumbList só em página indexável: módulo pausado (noindex) não
  // anuncia trilha pro Google; ao ativar no registry, volta sozinho.
  const breadcrumbSchema = indexable && resolved
    ? {
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: buildTerritorialBreadcrumbItems(resolved, canonicalUrl, module),
      }
    : null;

  // WebSite schema (apenas na landing)
  const websiteSchema = !module ? {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: 'Achegue-se',
    description: 'Plataforma hiperlocal de serviços e comunidade',
    url: baseUrl,
    potentialAction: {
      '@type': 'SearchAction',
      target: {
        '@type': 'EntryPoint',
        urlTemplate: `${baseUrl}/busca?q={search_term_string}`,
      },
      'query-input': 'required name=search_term_string',
    },
  } : null;

  return {
    place: placeSchema,
    breadcrumb: breadcrumbSchema,
    website: websiteSchema,
  };
}

export function TerritorialSEO({ resolved, baseUrl }: TerritorialSEOProps) {
  const { pathname } = useLocation();

  if (!resolved) return null;

  const module = resolveCurrentModule(pathname, baseUrl);
  const seoPolicy = resolveSeoPolicy(pathname);
  const canonicalPath = seoPolicy.canonicalPath;

  const meta = resolved.kind === 'location'
    ? buildTerritorialMetadata({
        kind: 'location',
        location: resolved.location,
        module,
        canonicalPath,
      })
    : buildTerritorialMetadata({
        kind: 'group',
        group: resolved.group,
        module,
        canonicalPath,
      });

  const structuredData = generateStructuredData(
    resolved,
    canonicalPath,
    module,
    seoPolicy.robots.startsWith('index'),
  );

  // Geo tags para localização
  const geoTags = resolved.kind === 'location' &&
    finiteCoordinate(resolved.location.metadata?.latitude) &&
    finiteCoordinate(resolved.location.metadata?.longitude) ? {
    latitude: resolved.location.metadata.latitude as number,
    longitude: resolved.location.metadata.longitude as number,
    placename: resolved.location.name,
    region: resolved.location.geographic_path,
  } : null;

  return (
    <Helmet>
      {/* Basic Meta Tags */}
      <title>{meta.title}</title>
      <meta name="description" content={meta.description} />
      <link rel="canonical" href={meta.canonical} />
      <meta name="author" content="Achegue-se" />
      <meta name="generator" content="Achegue-se Platform" />

      {/* Geo Tags */}
      {geoTags && (
        <>
          <meta name="geo.position" content={`${geoTags.latitude};${geoTags.longitude}`} />
          <meta name="geo.placename" content={geoTags.placename} />
          <meta name="geo.region" content={geoTags.region} />
          <meta name="ICBM" content={`${geoTags.latitude}, ${geoTags.longitude}`} />
        </>
      )}

      {/* Open Graph */}
      <meta property="og:type"        content={meta.og.type} />
      <meta property="og:title"       content={meta.og.title} />
      <meta property="og:description" content={meta.og.description} />
      <meta property="og:url"         content={meta.og.url} />
      <meta property="og:image"       content={meta.og.image} />
      <meta property="og:site_name"   content={meta.og.siteName} />
      <meta property="og:locale"      content={meta.og.locale} />

      {/* Twitter Card */}
      <meta name="twitter:card"        content={meta.twitter.card} />
      <meta name="twitter:title"       content={meta.twitter.title} />
      <meta name="twitter:description" content={meta.twitter.description} />
      <meta name="twitter:image"       content={meta.twitter.image} />

      <meta name="robots" content={seoPolicy.robots} />

      {/* Structured Data (JSON-LD) */}
      <script type="application/ld+json">
        {serializeJsonLd(structuredData.place)}
      </script>
      {structuredData.breadcrumb && (
        <script type="application/ld+json">
          {serializeJsonLd(structuredData.breadcrumb)}
        </script>
      )}
      {structuredData.website && (
        <script type="application/ld+json">
          {serializeJsonLd(structuredData.website)}
        </script>
      )}
    </Helmet>
  );
}

interface TerritorialFallbackSEOProps {
  pathname: string;
}

export function TerritorialFallbackSEO({ pathname }: TerritorialFallbackSEOProps) {
  const policy = resolveSeoPolicy(pathname);
  const origin = getPublicAppOrigin();
  const canonical = `${origin}${policy.canonicalPath}`;

  return (
    <Helmet>
      <link rel="canonical" href={canonical} />
      <meta name="robots" content={policy.robots} />
    </Helmet>
  );
}
