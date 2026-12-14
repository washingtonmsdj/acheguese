import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const read = (relativePath: string) =>
  fs.readFileSync(path.join(ROOT, relativePath), "utf8");

function readRootDescription(html: string): string {
  const match = html.match(/<meta[^>]*name="description"[^>]*content="([^"]+)"/);
  if (!match?.[1]) throw new Error("Root meta description not found");
  return match[1];
}

describe("public root static metadata identity", () => {
  it("keeps crawler metadata aligned with the approved root concept", () => {
    const html = read("index.html");
    const main = read("src/main.tsx");
    expect(html).toContain("<title>Achegue-se | Seu lugar, mais perto.</title>");
    expect(html).toContain(
      'property="og:title" content="Achegue-se | Seu lugar, mais perto."',
    );
    expect(html).toContain(
      'name="twitter:title" content="Achegue-se | Seu lugar, mais perto."',
    );
    // Sem og:url estatico (vazaria pra rota interna); a raiz emite em runtime.
    expect(html).not.toContain('property="og:url"');
    expect(read("src/shared/components/seo/SEO.tsx")).toContain(
      "{resolvedUrl && <meta property=\"og:url\" content={resolvedUrl} />}",
    );
    expect(readRootDescription(html)).toContain("empresas locais");
    expect(readRootDescription(html)).toContain("explore o mapa");
    expect(readRootDescription(html)).toContain("veja o que está perto");

    // index.html serves every SPA route: never publish a root canonical there.
    // Onda 7: canonical da raiz vive no Helmet da TerritoryEntryPage (remove
    // ao navegar); injeção no boot vazava pra rota interna na navegação SPA.
    expect(html).not.toContain('rel="canonical"');
    expect(main).not.toContain("publicRootCanonical");
    expect(read("src/app/pages/TerritoryEntryPage.tsx")).toContain('<SEO url="/" />');
  });

  it("keeps browser and PWA chrome on the canonical visual identity and MVP scope", () => {
    const html = read("index.html");
    const manifest = JSON.parse(read("public/manifest.json")) as {
      theme_color?: string;
      background_color?: string;
      description?: string;
      categories?: string[];
      shortcuts?: Array<{ url?: string }>;
    };
    const identity = read("docs/04-design/ACHEGUE-SE-VISUAL-IDENTITY.md");
    const css = read("src/index.css");

    expect(identity).toContain("#123E3D");
    expect(identity).toContain("#FAFBF7");
    expect(css).toContain("--brand-petroleum: 178.636 55% 15.686%; /* #123E3D */");
    expect(css).toContain("--brand-surface: 75 33.333% 97.647%; /* #FAFBF7 */");
    expect(identity).toContain("178.636 55% 15.686%");
    expect(identity).toContain("75 33.333% 97.647%");
    expect(html).toContain(
      'name="theme-color" media="(prefers-color-scheme: light)" content="#123E3D"',
    );
    expect(html).toContain(
      'name="theme-color" media="(prefers-color-scheme: dark)" content="#0E1F1E"',
    );
    expect(manifest.theme_color).toBe("#123E3D");
    expect(manifest.background_color).toBe("#FAFBF7");
    expect(manifest.description).toBe(readRootDescription(html));
    expect(manifest.categories).toEqual(["business", "navigation"]);

    const shortcutUrls = manifest.shortcuts?.map(({ url }) => url) ?? [];
    expect(shortcutUrls).toEqual(["/ba/salvador", "/empresas"]);
    expect(shortcutUrls).not.toEqual(
      expect.arrayContaining([
        "/comunidade",
        "/servicos",
        "/gastronomia",
        "/eventos",
        "/classificados",
        "/vagas",
      ]),
    );
  });
});
