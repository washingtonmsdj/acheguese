import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

import {
  generateSitemap,
  generateSitemapArtifacts,
  isTransientSitemapSourceError,
  SITEMAP_URL_CHUNK_SIZE,
} from "../generateSitemap";

const mvpSurfaceEnabled = (surface: string): boolean =>
  ["business", "map", "nearby"].includes(surface);
const launchCityPath = "/ba/salvador";

describe("generateSitemap", () => {
  it("gera URLs publicas canonicas sem portal comunitario nem legado /area/", () => {
    const sitemap = generateSitemap(
      [
        {
          status: "active",
          type: "district",
          geographic_path: "/br/ba/salvador/chapada-do-rio-vermelho",
        },
      ] as never,
      [
        {
          status: "active",
          slug: "complexo-do-nordeste-de-amaralina",
          members: [
            {
              geographic_path: "/br/ba/salvador/nordeste-de-amaralina",
            },
          ],
        },
      ] as never,
      "https://acheguese.com.br",
      mvpSurfaceEnabled,
      launchCityPath,
    );

    expect(sitemap).not.toContain("/area/");
    expect(sitemap).not.toContain("/comunidade/");
    expect(sitemap).toContain(
      "https://acheguese.com.br/ba/salvador/chapada-do-rio-vermelho",
    );
    expect(sitemap).toContain(
      "https://acheguese.com.br/ba/salvador/chapada-do-rio-vermelho/empresas",
    );
    expect(sitemap).not.toContain(
      "https://acheguese.com.br/ba/salvador/chapada-do-rio-vermelho/gastronomia",
    );
    expect(sitemap).toContain(
      "https://acheguese.com.br/ba/salvador/complexo-do-nordeste-de-amaralina",
    );
    expect(sitemap).toContain(
      "https://acheguese.com.br/ba/salvador/complexo-do-nordeste-de-amaralina/empresas",
    );
    expect(sitemap).toContain(
      "https://acheguese.com.br/ba/salvador/complexo-do-nordeste-de-amaralina/mapa",
    );
    expect(sitemap).not.toContain("/mobilidade");
    expect(sitemap).not.toContain("/eventos");
    expect(sitemap).not.toContain("/vagas");
  });


  it("nunca emite URL territorial sem rota real, mesmo com superficie ativa", () => {
    // gastronomia/servicos/eventos sao paginas top-level do portal; nao ha
    // rota /:state/:city/:territorio/<slug> para eles (portalView resolve
    // apenas empresas/mapa/perto-de-mim/busca). Ativar o modulo nao cria a
    // rota, entao o gerador nao pode anunciar essas URLs (NotFound).
    const locations = [
      {
        status: "active",
        type: "district",
        geographic_path: "/br/ba/salvador/chapada-do-rio-vermelho",
      },
    ] as never;
    const allEnabled = generateSitemap(
      locations,
      [],
      "https://acheguese.com.br",
      () => true,
      launchCityPath,
    );
    for (const slug of ["gastronomia", "servicos", "eventos"]) {
      expect(allEnabled).not.toContain(
        `https://acheguese.com.br/ba/salvador/chapada-do-rio-vermelho/${slug}`,
      );
    }
    for (const slug of ["mobilidade", "comunidade", "classificados", "vagas", "educacao", "pontos-turisticos"]) {
      expect(allEnabled).not.toContain(`/${slug}</loc>`);
      expect(allEnabled).not.toContain(`/${slug}/`);
    }
    // Territoriais com rota real seguem anunciadas.
    expect(allEnabled).toContain(
      "https://acheguese.com.br/ba/salvador/chapada-do-rio-vermelho/empresas</loc>",
    );
    expect(allEnabled).toContain(
      "https://acheguese.com.br/ba/salvador/chapada-do-rio-vermelho/mapa</loc>",
    );
    // E as areas ativas do portal entram no top-level.
    for (const path of ["/comercio", "/gastronomia", "/servicos", "/agenda"]) {
      expect(allEnabled).toContain(`https://acheguese.com.br${path}</loc>`);
    }
  });

  it("inclui top-level do portal somente com a superficie ativa", () => {
    const enabled = generateSitemap(
      [] as never,
      [],
      "https://acheguese.com.br",
      (surface) =>
        ["business", "gastronomy", "services", "events"].includes(surface),
      launchCityPath,
    );
    for (const path of ["/comercio", "/gastronomia", "/servicos", "/agenda"]) {
      expect(enabled).toContain(`https://acheguese.com.br${path}</loc>`);
    }

    const paused = generateSitemap(
      [] as never,
      [],
      "https://acheguese.com.br",
      () => false,
      launchCityPath,
    );
    for (const path of ["/comercio", "/gastronomia", "/servicos", "/agenda"]) {
      expect(paused).not.toContain(`https://acheguese.com.br${path}</loc>`);
    }
  });

  it("deduplica URLs canonicas quando pagina estatica e territorio convergem", () => {
    const sitemap = generateSitemap(
      [
        {
          status: "active",
          type: "city",
          geographic_path: "/br/ba/salvador",
        },
      ] as never,
      [],
      "https://acheguese.com.br",
      mvpSurfaceEnabled,
      launchCityPath,
    );

    const salvadorLocations =
      sitemap.match(
        /<loc>https:\/\/acheguese\.com\.br\/ba\/salvador<\/loc>/g,
      ) ?? [];

    expect(salvadorLocations).toHaveLength(1);
    expect(sitemap).toMatch(
      /<loc>https:\/\/acheguese\.com\.br\/ba\/salvador<\/loc>\s*<changefreq>daily<\/changefreq>\s*<priority>0\.95<\/priority>/,
    );
  });

  it("particiona inventarios grandes em sitemap index e chunks limitados", () => {
    const artifacts = generateSitemapArtifacts(
      [
        {
          status: "active",
          type: "district",
          geographic_path: "/br/ba/salvador/pituba",
        },
      ] as never,
      [],
      "https://acheguese.com.br",
      mvpSurfaceEnabled,
      launchCityPath,
      5,
    );

    const [root, ...chunks] = artifacts;
    expect(root.filename).toBe("sitemap.xml");
    expect(root.content).toContain("<sitemapindex");
    expect(chunks.length).toBeGreaterThan(1);

    const childReferences =
      root.content.match(
        /<loc>https:\/\/acheguese\.com\.br\/sitemap-\d+\.xml<\/loc>/g,
      ) ?? [];
    expect(childReferences).toHaveLength(chunks.length);

    const urls = chunks.flatMap((chunk) => {
      const chunkUrls = [...chunk.content.matchAll(/<loc>([^<]+)<\/loc>/g)].map(
        (match) => match[1],
      );
      expect(chunk.filename).toMatch(/^sitemap-\d+\.xml$/);
      expect(chunk.content).toContain("<urlset");
      expect(chunk.urlCount).toBe(chunkUrls.length);
      expect(chunkUrls.length).toBeLessThanOrEqual(5);
      return chunkUrls;
    });

    expect(new Set(urls).size).toBe(urls.length);
    expect(urls).toContain("https://acheguese.com.br/ba/salvador/pituba");
  });

  it("mantem margem abaixo do limite de 50 mil URLs por sitemap", () => {
    expect(SITEMAP_URL_CHUNK_SIZE).toBeLessThanOrEqual(50_000);
    expect(SITEMAP_URL_CHUNK_SIZE).toBeGreaterThan(0);
  });

  it("classifica somente falhas transitorias de rede/upstream/banco como fallback permitido", () => {
    expect(
      isTransientSitemapSourceError(
        new Error("supabase.co | 522: Connection timed out"),
      ),
    ).toBe(true);
    expect(isTransientSitemapSourceError(new Error("fetch failed"))).toBe(true);
    expect(isTransientSitemapSourceError({ message: "HTTP 503 upstream" })).toBe(true);
    expect(
      isTransientSitemapSourceError({
        message: "TypeError: terminated",
        details: "Caused by: Error: read ECONNRESET (ECONNRESET)",
      }),
    ).toBe(true);
    expect(
      isTransientSitemapSourceError({
        message: "request failed",
        cause: { code: "ETIMEDOUT", message: "socket timeout" },
      }),
    ).toBe(true);
    expect(
      isTransientSitemapSourceError({
        code: "57014",
        message: "canceling statement due to statement timeout",
      }),
    ).toBe(true);

    expect(
      isTransientSitemapSourceError(new Error("column geographic_path does not exist")),
    ).toBe(false);
    expect(isTransientSitemapSourceError(new Error("Invalid API key"))).toBe(false);
  });

  it("mantem leitura de build do sitemap na projecao territorial minima", () => {
    const generator = readFileSync(
      "src/core/routing/seo/generateSitemap.ts",
      "utf8",
    );
    const releaseScript = readFileSync(
      "tools/release/generate-sitemap.ts",
      "utf8",
    );
    const locationReader = readFileSync(
      "src/core/location/services/LocationsReadService.ts",
      "utf8",
    );

    expect(generator).toContain("getAllCompleteForPublicRouting()");
    expect(generator).not.toContain("LocationsReadService.getAllComplete()");
    expect(generator).toContain("allowTransientSourceFallback");
    expect(generator).toContain("static-fallback");
    expect(releaseScript).not.toContain('process.env.VERCEL === "1"');
    expect(releaseScript).toContain("SITEMAP_ALLOW_TRANSIENT_SOURCE_FALLBACK");
    expect(releaseScript).toContain("requireRemoteSource: !allowFallback");
    expect(releaseScript).toContain("resolveLaunchTerritoryEnvironment");
    expect(releaseScript).toContain("launchCityPath: launchEnvironment.cityPath");
    expect(generator).toContain("launchCityPath: string");
    expect(generator).not.toContain("path: '/ba/salvador'");
    expect(locationReader).toContain(
      '"id,type,status,geographic_path,metadata"',
    );
    expect(locationReader).toContain('.in("type", ["city", "district", "neighborhood"])');
    expect(locationReader).toContain('.eq("status", "active")');
    expect(locationReader).toContain('.order("geographic_path")');
    expect(locationReader).toContain('.limit(COMPLETE_READ_PAGE_SIZE)');
    expect(locationReader).toContain('.gt("geographic_path", cursor)');
    const publicRoutingStart = locationReader.indexOf(
      "static async getAllCompleteForPublicRouting()",
    );
    const publicRoutingEnd = locationReader.indexOf(
      "static async getById(",
      publicRoutingStart,
    );
    const publicRoutingReader = locationReader.slice(
      publicRoutingStart,
      publicRoutingEnd,
    );
    expect(publicRoutingStart).toBeGreaterThanOrEqual(0);
    expect(publicRoutingEnd).toBeGreaterThan(publicRoutingStart);
    expect(publicRoutingReader).not.toContain('{ count: "exact" }');
    expect(publicRoutingReader).not.toContain(".range(");
  });

  it("mantem artefatos publicos sem URLs legadas de comunidade", () => {
    const publicArtifacts = [
      readFileSync("public/sitemap.xml", "utf8"),
      readFileSync("public/manifest.json", "utf8"),
    ].join("\n");

    expect(publicArtifacts).not.toContain("/area/");
    expect(publicArtifacts).not.toContain("http://localhost");
    expect(publicArtifacts).not.toContain("/comunidade/");
    expect(publicArtifacts).not.toContain("https://acheguese.com.br/mobilidade/");
    expect(publicArtifacts).not.toContain("https://acheguese.com.br/eventos/");
    expect(publicArtifacts).not.toContain("https://acheguese.com.br/vagas/");
    expect(publicArtifacts).not.toContain("https://acheguese.com.br/educacao/");
    expect(publicArtifacts).not.toContain("https://acheguese.com.br/comunicacao/");

    // Snapshot commitado: nenhuma URL territorial sem rota real e as areas
    // ativas do portal presentes no top-level.
    const sitemap = readFileSync("public/sitemap.xml", "utf8");
    const paths = [...sitemap.matchAll(/<loc>https:\/\/acheguese\.com\.br([^<]*)<\/loc>/g)].map(
      (match) => match[1] || "/",
    );
    for (const path of paths) {
      const segments = path.split("/").filter(Boolean);
      if (segments.length > 1) {
        expect(
          segments.some((segment) =>
            ["gastronomia", "servicos", "eventos"].includes(segment),
          ),
          `URL territorial morta no sitemap: ${path}`,
        ).toBe(false);
      }
    }
    for (const path of ["/comercio", "/gastronomia", "/servicos", "/agenda"]) {
      expect(paths).toContain(path);
    }

    // Robots: grupo especifico com Allow: / repete os Disallow privados
    // (grupos nao herdam as regras do *).
    const robots = readFileSync("public/robots.txt", "utf8");
    const groups = robots.split(/\n(?=User-agent:)/);
    for (const group of groups) {
      if (!/^Allow: \/$/m.test(group) || /^Disallow: \/$/m.test(group)) continue;
      for (const prefix of ["/admin/", "/conta/", "/checkout/", "/pagamento/", "/central/", "/api/"]) {
        expect(group, `grupo robots sem Disallow: ${prefix}`).toContain(
          `Disallow: ${prefix}`,
        );
      }
    }
  });
});
