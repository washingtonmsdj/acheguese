/**
 * generateSitemap - Gerador de sitemap dinamico
 *
 * Gera sitemap.xml com rotas territoriais canonicas e paginas publicas.
 * Em producao, particiona automaticamente inventarios acima do limite do protocolo.
 */

import { logger } from '@/shared/utils/logger';
import {
  PRIVACY_POLICY_PATH,
  SUPPORT_PATH,
  TERMS_OF_SERVICE_PATH,
} from '@/shared/constants/legal';
import { AGENDA_PUBLIC_PATH, APP_MODULE_SLUGS, buildAppModulePath } from '@/shared/config/moduleSlugs';
import { territorialGroupService, type TerritorialGroupWithMembers } from '@/core/territorial';
import {
  MODULE_SLUGS,
  buildGroupBaseUrl,
  buildModuleTerritoryUrl,
  geoPathToPublicUrl,
} from '@/core/routing/utils/territoryUrls';
import { touristPointPublicRoutes } from '@/core/guide/tourist-points/routes/touristPointPublicRoutes';
import {
  LocationsReadService,
  type PublicRoutingLocationRecord,
} from '@/core/location/services/LocationsReadService';
import {
  isTerritoryVisibleInLanding,
  type TerritoryVisibilityMetadata,
} from '@/core/routing/utils/territoryVisibility';
import {
  LAUNCH_COMMUNITY_MEMBER_SLUGS,
  LAUNCH_COMMUNITY_SLUG,
} from '@/core/routing/utils/publicTerritoryFallbacks';
import { readdir, unlink, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

interface SitemapUrl {
  loc: string;
  lastmod?: string;
  changefreq?: 'always' | 'hourly' | 'daily' | 'weekly' | 'monthly' | 'yearly' | 'never';
  priority?: number;
}

type SitemapLocation = Omit<PublicRoutingLocationRecord, 'id'>;

export interface SitemapArtifact {
  filename: string;
  content: string;
  urlCount: number;
}

export type SitemapSurfaceKey =
  | 'business'
  | 'gastronomy'
  | 'services'
  | 'classifieds'
  | 'touristPoints'
  | 'mobility'
  | 'community'
  | 'events'
  | 'jobs'
  | 'education'
  | 'map'
  | 'nearby';

export type SitemapSurfacePredicate = (surface: SitemapSurfaceKey) => boolean;

export interface GenerateAndSaveSitemapOptions {
  /**
   * Lifecycle is resolved by the release/app composition boundary.
   * Core routing must not import app/config or own product activation state.
   */
  isSurfaceEnabled: SitemapSurfacePredicate;
  launchCityPath: string;
  /**
   * Release-only resilience. A transient upstream/network failure may publish
   * the deterministic static sitemap instead of blocking the frontend build.
   * Schema/auth/application errors remain fatal.
   */
  allowTransientSourceFallback?: boolean;
  /**
   * Snapshot refresh guard: refuse to overwrite the committed snapshot
   * when the inventory did not come from the remote source. The build
   * never generates; it validates the committed snapshot instead.
   */
  requireRemoteSource?: boolean;
}

export interface GenerateAndSaveSitemapSummary {
  source: 'remote' | 'static-fallback';
  files: string[];
  urls: number;
  locations: number;
  groups: number;
}

interface SitemapInventory {
  locations: SitemapLocation[];
  groups: TerritorialGroupWithMembers[];
  source: 'remote' | 'static-fallback';
}

interface TerritorySitemapModule {
  surface: SitemapSurfaceKey;
  buildUrl: (territoryPath: string) => string;
}

const SITEMAP_PROTOCOL_MAX_URLS = 50_000;
export const SITEMAP_URL_CHUNK_SIZE = 45_000;

const TERRITORY_SITEMAP_MODULES: readonly TerritorySitemapModule[] = [
  {
    surface: 'business',
    buildUrl: (territoryPath) => buildModuleTerritoryUrl(MODULE_SLUGS.business, territoryPath),
  },
  {
    surface: 'gastronomy',
    buildUrl: (territoryPath) => buildModuleTerritoryUrl(MODULE_SLUGS.gastronomy, territoryPath),
  },
  {
    surface: 'services',
    buildUrl: (territoryPath) => buildModuleTerritoryUrl(MODULE_SLUGS.services, territoryPath),
  },
  {
    surface: 'classifieds',
    buildUrl: (territoryPath) => buildModuleTerritoryUrl(MODULE_SLUGS.classifieds, territoryPath),
  },
  {
    surface: 'touristPoints',
    buildUrl: (territoryPath) => touristPointPublicRoutes.listFromTerritoryPath(territoryPath),
  },
  {
    surface: 'mobility',
    buildUrl: (territoryPath) => buildModuleTerritoryUrl(MODULE_SLUGS.mobility, territoryPath),
  },
  {
    surface: 'community',
    buildUrl: (territoryPath) => buildModuleTerritoryUrl(MODULE_SLUGS.community, territoryPath),
  },
  // events fora do territorial: /<territorio>/eventos nao tem rota montada;
  // o destino vivo /agenda entra em PORTAL_TOP_LEVEL_PAGES.
  {
    surface: 'jobs',
    buildUrl: (territoryPath) => buildModuleTerritoryUrl(MODULE_SLUGS.jobs, territoryPath),
  },
  {
    surface: 'education',
    buildUrl: (territoryPath) => buildModuleTerritoryUrl(MODULE_SLUGS.education, territoryPath),
  },
  {
    surface: 'map',
    buildUrl: (territoryPath) => buildModuleTerritoryUrl(MODULE_SLUGS.map, territoryPath),
  },
];

/**
 * Portal top-level surfaces (decisao do dono 2026-12-13: o portal e a
 * verdade). These paths are the portal's own routes, not module slugs
 * (business -> /comercio, events -> /agenda), so they are declared here
 * and gated by the same lifecycle predicate as the territorial URLs.
 * Portal-native areas without a lifecycle key (cultura, populacao,
 * oportunidades) stay out until they get an activation surface.
 */
const PORTAL_TOP_LEVEL_PAGES: readonly {
  surface: SitemapSurfaceKey;
  path: string;
  priority: number;
}[] = [
  { surface: 'business', path: '/comercio', priority: 0.8 },
  { surface: 'gastronomy', path: '/gastronomia', priority: 0.8 },
  { surface: 'services', path: '/servicos', priority: 0.8 },
  { surface: 'events', path: AGENDA_PUBLIC_PATH, priority: 0.7 },
];

function normalizeBaseUrl(value: string): string {
  return value.trim().replace(/\/+$/, '');
}

function resolveSitemapBaseUrl(explicitBaseUrl?: string): string {
  const envBaseUrl =
    typeof process !== 'undefined'
      ? process.env.VITE_PUBLIC_SITE_URL || ''
      : '';

  const resolvedBaseUrl = (explicitBaseUrl || envBaseUrl).trim();
  if (!resolvedBaseUrl) {
    throw new Error(
      'Sitemap base URL not configured. Define VITE_PUBLIC_SITE_URL.',
    );
  }

  return normalizeBaseUrl(resolvedBaseUrl);
}

function asTerritoryVisibilityMetadata(
  value: unknown,
): TerritoryVisibilityMetadata | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as TerritoryVisibilityMetadata;
}

function errorText(error: unknown, depth = 0): string {
  if (depth > 3 || error == null) return '';
  if (typeof error === 'string') return error;

  if (error instanceof Error) {
    const cause =
      'cause' in error
        ? errorText((error as Error & { cause?: unknown }).cause, depth + 1)
        : '';
    return [error.name, error.message, cause].filter(Boolean).join(': ');
  }

  if (typeof error === 'object') {
    const record = error as Record<string, unknown>;
    return ['name', 'message', 'details', 'hint', 'code', 'cause']
      .map((key) =>
        key === 'cause'
          ? errorText(record[key], depth + 1)
          : String(record[key] ?? ''),
      )
      .filter(Boolean)
      .join(' | ');
  }

  return String(error);
}

export function isTransientSitemapSourceError(error: unknown): boolean {
  const message = errorText(error).toLowerCase();
  return (
    /\b(?:408|429|502|503|504|520|521|522|523|524)\b/.test(message) ||
    /\b(?:econnreset|econnrefused|etimedout|enotfound|eai_again)\b/.test(message) ||
    /\bpgrst002\b/.test(message) ||
    message.includes('could not query the database for the schema cache') ||
    message.includes('connection timed out') ||
    message.includes('connection timeout') ||
    message.includes('gateway timeout') ||
    message.includes('service unavailable') ||
    message.includes('bad gateway') ||
    message.includes('too many requests') ||
    message.includes('request timeout') ||
    message.includes('statement timeout') ||
    message.includes('origin is unreachable') ||
    message.includes('web server is down') ||
    message.includes('fetch failed') ||
    message.includes('network error') ||
    message.includes('network request failed')
  );
}

/**
 * Recorte de lancamento: o sitemap so anuncia o que ja foi integrado.
 * Bairros fora do recorte respondem "em breve" com noindex, entao
 * nao podem aparecer aqui. Integrar um bairro e adiciona-lo ao grupo oficial.
 */
function isLocationInLaunchScope(
  location: SitemapLocation,
  launchCityPath: string,
): boolean {
  const publicPath = geoPathToPublicUrl(location.geographic_path);
  if (publicPath === launchCityPath) return true;
  // Bairros only count inside the launch city. A bare slug match would pull in
  // same-named places from other states (e.g. /pe/santa-cruz).
  if (!publicPath.startsWith(`${launchCityPath}/`)) return false;

  const slug = publicPath.split('/').filter(Boolean).at(-1) ?? '';
  return LAUNCH_COMMUNITY_MEMBER_SLUGS.includes(slug);
}

function findLaunchCityGroupMember(
  group: TerritorialGroupWithMembers,
  launchCityPath: string,
): TerritorialGroupWithMembers['members'][number] | undefined {
  const launchCityPrefix = `${geoPathToPublicUrl(launchCityPath)}/`;

  return group.members.find((member) => {
    if (member.parent_id !== group.anchor_city_id) return false;
    return geoPathToPublicUrl(member.geographic_path).startsWith(launchCityPrefix);
  });
}

async function loadSitemapInventory(
  options: GenerateAndSaveSitemapOptions,
): Promise<SitemapInventory> {
  try {
    const [locations, groups] = await Promise.all([
      LocationsReadService.getAllCompleteForPublicRouting(),
      territorialGroupService.listAllGroups(),
    ]);

    return {
      locations: locations.filter(
        (location) =>
          isTerritoryVisibleInLanding(
            asTerritoryVisibilityMetadata(location.metadata),
          ) && isLocationInLaunchScope(location, options.launchCityPath),
      ),
      groups: groups.filter(
        (group) =>
          isTerritoryVisibleInLanding(
            asTerritoryVisibilityMetadata(group.metadata),
          ) &&
          group.slug === LAUNCH_COMMUNITY_SLUG &&
          findLaunchCityGroupMember(group, options.launchCityPath) !== undefined,
      ),
      source: 'remote',
    };
  } catch (error: unknown) {
    if (
      !options.allowTransientSourceFallback ||
      !isTransientSitemapSourceError(error)
    ) {
      throw error;
    }

    logger.warn('generateAndSaveSitemap.transient-source-fallback', {
      reason: errorText(error).slice(0, 240),
    });

    return {
      locations: [],
      groups: [],
      source: 'static-fallback',
    };
  }
}

function generateTerritoryUrls(
  baseUrl: string,
  publicPath: string,
  isGroup: boolean,
  isSurfaceEnabled: SitemapSurfacePredicate,
): SitemapUrl[] {
  const urls: SitemapUrl[] = [
    {
      loc: `${baseUrl}${publicPath}`,
      changefreq: 'daily',
      priority: isGroup ? 0.9 : 0.8,
    },
  ];

  TERRITORY_SITEMAP_MODULES.filter((module) => isSurfaceEnabled(module.surface)).forEach((module) => {
    urls.push({
      loc: `${baseUrl}${module.buildUrl(publicPath)}`,
      changefreq: 'daily',
      priority: 0.7,
    });
  });

  return urls;
}

function deduplicateSitemapUrls(urls: SitemapUrl[]): SitemapUrl[] {
  const seenLocations = new Set<string>();

  return urls.filter((url) => {
    if (seenLocations.has(url.loc)) return false;
    seenLocations.add(url.loc);
    return true;
  });
}

function collectSitemapUrls(
  locations: SitemapLocation[],
  groups: TerritorialGroupWithMembers[],
  baseUrl: string,
  isSurfaceEnabled: SitemapSurfacePredicate,
  launchCityPath: string,
): SitemapUrl[] {
  const normalizedBaseUrl = resolveSitemapBaseUrl(baseUrl);
  const urls: SitemapUrl[] = [
    {
      loc: normalizedBaseUrl,
      changefreq: 'daily',
      priority: 1.0,
    },
  ];

  const staticPages = [
    { path: launchCityPath, priority: 0.95, changefreq: 'daily' as const },
    ...(isSurfaceEnabled('nearby')
      ? [
          {
            path: buildAppModulePath(APP_MODULE_SLUGS.nearby),
            priority: 0.8,
            changefreq: 'daily' as const,
          },
        ]
      : []),
    ...PORTAL_TOP_LEVEL_PAGES.filter((page) =>
      isSurfaceEnabled(page.surface),
    ).map((page) => ({
      path: page.path,
      priority: page.priority,
      changefreq: 'weekly' as const,
    })),
    { path: '/como-funciona', priority: 0.7, changefreq: 'monthly' as const },
    { path: '/sobre', priority: 0.6, changefreq: 'monthly' as const },
    { path: SUPPORT_PATH, priority: 0.6, changefreq: 'monthly' as const },
    { path: TERMS_OF_SERVICE_PATH, priority: 0.3, changefreq: 'monthly' as const },
    { path: PRIVACY_POLICY_PATH, priority: 0.3, changefreq: 'monthly' as const },
  ];

  staticPages.forEach((page) => {
    urls.push({
      loc: `${normalizedBaseUrl}${page.path}`,
      changefreq: page.changefreq,
      priority: page.priority,
    });
  });

  locations
    .filter((location) => location.status === 'active')
    .forEach((location) => {
      const publicPath = geoPathToPublicUrl(location.geographic_path);
      urls.push(
        ...generateTerritoryUrls(
          normalizedBaseUrl,
          publicPath,
          false,
          isSurfaceEnabled,
        ),
      );
    });

  groups
    .filter(
      (group) =>
        group.status === 'active' &&
        findLaunchCityGroupMember(group, launchCityPath) !== undefined,
    )
    .forEach((group) => {
      const launchCityMember = findLaunchCityGroupMember(group, launchCityPath);
      if (launchCityMember?.geographic_path) {
        const groupPath = buildGroupBaseUrl(
          group,
          launchCityMember.geographic_path,
        );
        urls.push(
          ...generateTerritoryUrls(
            normalizedBaseUrl,
            groupPath,
            true,
            isSurfaceEnabled,
          ),
        );
      }
    });

  return deduplicateSitemapUrls(urls);
}

function renderSitemapUrlset(urls: SitemapUrl[]): string {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls.map((url) =>
      [
        '  <url>',
        `    <loc>${url.loc}</loc>`,
        url.lastmod ? `    <lastmod>${url.lastmod}</lastmod>` : null,
        url.changefreq ? `    <changefreq>${url.changefreq}</changefreq>` : null,
        url.priority !== undefined ? `    <priority>${url.priority}</priority>` : null,
        '  </url>',
      ]
        .filter((line): line is string => line !== null)
        .join('\n'),
    ),
    '</urlset>',
  ].join('\n');
}

function renderSitemapIndex(baseUrl: string, filenames: string[]): string {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...filenames.map((filename) =>
      [
        '  <sitemap>',
        `    <loc>${baseUrl}/${filename}</loc>`,
        '  </sitemap>',
      ].join('\n'),
    ),
    '</sitemapindex>',
  ].join('\n');
}

export function generateSitemap(
  locations: SitemapLocation[],
  groups: TerritorialGroupWithMembers[],
  baseUrl: string,
  isSurfaceEnabled: SitemapSurfacePredicate,
  launchCityPath: string,
): string {
  return renderSitemapUrlset(
    collectSitemapUrls(
      locations,
      groups,
      baseUrl,
      isSurfaceEnabled,
      launchCityPath,
    ),
  );
}

export function generateSitemapArtifacts(
  locations: SitemapLocation[],
  groups: TerritorialGroupWithMembers[],
  baseUrl: string,
  isSurfaceEnabled: SitemapSurfacePredicate,
  launchCityPath: string,
  maxUrlsPerFile = SITEMAP_URL_CHUNK_SIZE,
): SitemapArtifact[] {
  if (
    !Number.isInteger(maxUrlsPerFile) ||
    maxUrlsPerFile <= 0 ||
    maxUrlsPerFile > SITEMAP_PROTOCOL_MAX_URLS
  ) {
    throw new Error(
      `maxUrlsPerFile must be an integer between 1 and ${SITEMAP_PROTOCOL_MAX_URLS}.`,
    );
  }

  const normalizedBaseUrl = resolveSitemapBaseUrl(baseUrl);
  const urls = collectSitemapUrls(
    locations,
    groups,
    normalizedBaseUrl,
    isSurfaceEnabled,
    launchCityPath,
  );

  if (urls.length <= maxUrlsPerFile) {
    return [
      {
        filename: 'sitemap.xml',
        content: renderSitemapUrlset(urls),
        urlCount: urls.length,
      },
    ];
  }

  const chunks: SitemapArtifact[] = [];
  for (let offset = 0; offset < urls.length; offset += maxUrlsPerFile) {
    const chunkUrls = urls.slice(offset, offset + maxUrlsPerFile);
    const filename = `sitemap-${chunks.length + 1}.xml`;
    chunks.push({
      filename,
      content: renderSitemapUrlset(chunkUrls),
      urlCount: chunkUrls.length,
    });
  }

  return [
    {
      filename: 'sitemap.xml',
      content: renderSitemapIndex(
        normalizedBaseUrl,
        chunks.map((chunk) => chunk.filename),
      ),
      urlCount: 0,
    },
    ...chunks,
  ];
}

async function removeStaleSitemapChunks(outputDirectory: string): Promise<void> {
  const entries = await readdir(outputDirectory);
  await Promise.all(
    entries
      .filter((entry) => /^sitemap-\d+\.xml$/.test(entry))
      .map((entry) => unlink(resolve(outputDirectory, entry))),
  );
}

export async function generateAndSaveSitemap(
  options: GenerateAndSaveSitemapOptions,
): Promise<GenerateAndSaveSitemapSummary> {
  const inventory = await loadSitemapInventory(options);
  if (options.requireRemoteSource && inventory.source !== 'remote') {
    throw new Error(
      'Sitemap snapshot refresh refused: inventory source is ' +
        `${inventory.source}, not remote. Committed snapshot left untouched.`,
    );
  }
  const outputDirectory = resolve(process.cwd(), 'public');
  const artifacts = generateSitemapArtifacts(
    inventory.locations,
    inventory.groups,
    resolveSitemapBaseUrl(),
    options.isSurfaceEnabled,
    options.launchCityPath,
  );

  await removeStaleSitemapChunks(outputDirectory);

  const rootArtifact = artifacts.find((artifact) => artifact.filename === 'sitemap.xml');
  if (!rootArtifact) {
    throw new Error('Sitemap root artifact was not generated.');
  }

  for (const artifact of artifacts) {
    if (artifact.filename === 'sitemap.xml') continue;
    await writeFile(resolve(outputDirectory, artifact.filename), artifact.content, 'utf8');
  }
  await writeFile(
    resolve(outputDirectory, rootArtifact.filename),
    rootArtifact.content,
    'utf8',
  );

  const summary: GenerateAndSaveSitemapSummary = {
    source: inventory.source,
    files: artifacts.map((artifact) => artifact.filename),
    urls: artifacts.reduce((total, artifact) => total + artifact.urlCount, 0),
    locations: inventory.locations.length,
    groups: inventory.groups.length,
  };
  logger.info('generateAndSaveSitemap.success', {
    outputDirectory,
    ...summary,
    files: summary.files.length,
  });
  return summary;
}