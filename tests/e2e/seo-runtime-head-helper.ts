import { expect } from "@playwright/test";

// Helper compartilhado das specs de head em runtime (ondas 24 e 25):
// le o <head> do DOM renderizado no preview e espera ele ESTABILIZADO
// (titulo proprio E canonical proprio juntos — esperar so o titulo
// provaria o ramo de loading de algumas paginas, nao a pagina).

export const FALLBACK_TITLE = "Achegue-se - Comunidade hiperlocal";

export type HeadSnapshot = {
  title: string;
  canonical: string | null;
  robots: string | null;
  ogUrl: string | null;
};

export async function readHead(
  page: import("@playwright/test").Page,
): Promise<HeadSnapshot> {
  return page.evaluate(() => {
    const canonical = document.querySelector('link[rel="canonical"]');
    const robots = document.querySelector('meta[name="robots"]');
    const ogUrl = document.querySelector('meta[property="og:url"]');
    return {
      title: document.title,
      canonical: canonical?.getAttribute("href") ?? null,
      robots: robots?.getAttribute("content") ?? null,
      ogUrl: ogUrl?.getAttribute("content") ?? null,
    };
  });
}

export type ExpectOwnHeadOptions = {
  // A home (/) usa o SEO sem `title` de proposito: o titulo dela E o
  // titulo padrao da marca. Nesse caso o titulo esperado e o proprio
  // FALLBACK_TITLE e a assercao "diferente do fallback" nao se aplica.
  allowDefaultTitle?: boolean;
  logPrefix?: string;
};

export async function expectOwnHead(
  page: import("@playwright/test").Page,
  path: string,
  expectedTitle: string | RegExp,
  expectedCanonicalPath: string,
  options: ExpectOwnHeadOptions = {},
) {
  await page.goto(path, { waitUntil: "domcontentloaded" });
  // Espera o head ESTABILIZADO: titulo proprio E canonical proprio juntos.
  // (O ramo de loading da landing de estado emite titulo/canonical
  // transitorios; esperar so o titulo provaria o loading, nao a pagina.)
  await expect
    .poll(
      async () => {
        const head = await readHead(page);
        const titleOk =
          typeof expectedTitle === "string"
            ? head.title === expectedTitle
            : expectedTitle.test(head.title);
        const canonicalOk =
          head.canonical !== null &&
          new URL(head.canonical).pathname === expectedCanonicalPath;
        return titleOk && canonicalOk ? head.title : "";
      },
      { timeout: 90_000 },
    )
    .not.toBe("");
  const head = await readHead(page);
  console.log(`[${options.logPrefix ?? "runtime-head"}] ${path} ->`, JSON.stringify(head));
  if (!options.allowDefaultTitle) {
    expect(head.title).not.toBe(FALLBACK_TITLE);
  }
  expect(head.canonical, "canonical proprio presente").not.toBeNull();
  const canonicalUrl = new URL(head.canonical as string);
  expect(canonicalUrl.pathname).toBe(expectedCanonicalPath);
  expect(canonicalUrl.search).toBe("");
  // Superficies indexaveis por desenho: sem noindex.
  expect(head.robots ?? "").not.toContain("noindex");
  // og:url acompanha o canonical quando emitido.
  if (head.ogUrl) {
    expect(new URL(head.ogUrl).pathname).toBe(expectedCanonicalPath);
  }
  return head;
}
