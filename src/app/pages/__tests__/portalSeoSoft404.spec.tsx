import { readFileSync } from "node:fs";
import { join } from "node:path";

import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { HelmetProvider } from "react-helmet-async";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GASTRONOMY_PUBLIC_ROUTE_SEGMENTS } from "@/core/verticals/gastronomy/routes/gastronomyPublicRoutes";
import { APP_MODULE_SLUGS } from "@/shared/config/moduleSlugs";

import NordesteAreaPage from "../NordesteAreaPage";
import NordesteRestaurantPage from "../NordesteRestaurant";
import { AREAS, LEGACY_NORDESTE_BASE } from "../nordeste/areas";

// Shell e seções são pesados e irrelevantes p/ o contrato de head/404.
vi.mock("../NordesteShell", () => ({
  NordesteShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("../NordesteAgenda", () => ({ AgendaSection: () => null }));
vi.mock("../NordesteCultura", () => ({ CulturaSection: () => null }));
vi.mock("../NordesteDirectory", () => ({
  BusinessDirectory: () => null,
  OpportunitiesSection: () => null,
  ServicesSection: () => null,
}));
vi.mock("../NordesteGastronomia", () => ({
  GastronomyPage: () => null,
  SaveButton: () => null,
}));
vi.mock("../NordestePopulation", () => ({ PopulationSection: () => null }));
vi.mock("@/shared/utils/errorTracking", () => ({ trackNotFound: vi.fn() }));

function renderAt(entry: string, element: React.ReactNode, path = "*") {
  return render(
    <HelmetProvider>
      <MemoryRouter initialEntries={[entry]}>
        <Routes>
          <Route path={path} element={element} />
        </Routes>
      </MemoryRouter>
    </HelmetProvider>,
  );
}

const robotsMeta = () =>
  document.head.querySelector<HTMLMetaElement>('meta[name="robots"]')?.content;
const canonicalHref = () =>
  document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.href;

beforeEach(() => {
  document.head.replaceChildren();
  document.title = "";
});
afterEach(() => cleanup());

describe("portal soft-404 honesto", () => {
  it.each(["zzz-inexistente-zzz", GASTRONOMY_PUBLIC_ROUTE_SEGMENTS.favorites, GASTRONOMY_PUBLIC_ROUTE_SEGMENTS.orders])(
    "slug /gastronomia/%s inexistente/reservado renderiza 404 noindex, sem redirect nem canonical",
    async (slug) => {
      renderAt(`/gastronomia/${slug}`, <NordesteRestaurantPage />, "/gastronomia/:slug");

      expect(await screen.findByRole("heading", { name: "Página não encontrada" })).toBeTruthy();
      await waitFor(() => expect(robotsMeta()).toBe("noindex, nofollow"));
      expect(canonicalHref()).toBeUndefined();
      expect(document.title).toContain("Página não encontrada");
    },
  );

  it("área inexistente renderiza 404 noindex em vez de redirect p/ home", async () => {
    renderAt("/zzz", <NordesteAreaPage area="zzz-inexistente" />);

    expect(await screen.findByRole("heading", { name: "Página não encontrada" })).toBeTruthy();
    await waitFor(() => expect(robotsMeta()).toBe("noindex, nofollow"));
    expect(canonicalHref()).toBeUndefined();
  });
});

describe("meta/canonical do portal (SSOT)", () => {
  it("área válida emite title/description próprios e canonical sem query de filtro", async () => {
    const comercio = AREAS.find((a) => a.slug === "comercio")!;
    renderAt("/comercio?q=pizza&bairro=santa-cruz", <NordesteAreaPage area="comercio" />);

    await waitFor(() => expect(canonicalHref()).toBeTruthy());
    expect(canonicalHref()).toMatch(/\/comercio$/);
    expect(canonicalHref()).not.toContain("?");
    expect(
      document.head.querySelector<HTMLMetaElement>('meta[property="og:url"]')?.content,
    ).toBe(canonicalHref());
    expect(document.title).toContain(comercio.title);
    expect(
      document.head.querySelector<HTMLMetaElement>('meta[name="description"]')?.content,
    ).toBe(comercio.lead);
    expect(robotsMeta()).toBeUndefined();
  });

  it("home/restaurante derivam canonical das fontes únicas de URL, sem document.title solto", () => {
    const read = (name: string) =>
      readFileSync(join(process.cwd(), "src/app/pages", name), "utf8");
    const home = read("NordesteHomePage.tsx");
    const restaurant = read("NordesteRestaurant.tsx");
    const area = read("NordesteAreaPage.tsx");

    expect(home).toMatch(/url=\{\s*NORDESTE_HOME\s*\}/);
    expect(restaurant).toMatch(/url=\{\s*placePath\(place\)\s*\}/);
    expect(area).toMatch(/url=\{\s*areaPath\(meta\.slug\)\s*\}/);
    for (const source of [home, restaurant, area]) {
      expect(source).not.toMatch(/document\.title\s*=/);
    }
    // JSON-LD usa a mesma URL canônica, não origin/pathname da visita.
    expect(restaurant).toMatch(/buildPublicAbsoluteUrl\(\s*placePath\(place\)\s*\)/);
    expect(restaurant).not.toMatch(/window\.location\.origin/);
  });
});

describe("config estática (vercel.json) sem Edge", () => {
  it("legado e segmentos pessoais reservados levam X-Robots-Tag noindex", () => {
    const config = JSON.parse(readFileSync(join(process.cwd(), "vercel.json"), "utf8")) as {
      headers: Array<{
        source: string;
        headers: Array<{ key: string; value: string }>;
      }>;
    };
    const noindexSources = config.headers
      .filter((entry) =>
        entry.headers.some(
          (header) => header.key === "X-Robots-Tag" && header.value === "noindex, nofollow",
        ),
      )
      .map((entry) => entry.source);

    expect(noindexSources).toEqual(
      expect.arrayContaining([
        `${LEGACY_NORDESTE_BASE}/:path*`,
        `/${APP_MODULE_SLUGS.gastronomy}/${GASTRONOMY_PUBLIC_ROUTE_SEGMENTS.favorites}`,
        `/${APP_MODULE_SLUGS.gastronomy}/${GASTRONOMY_PUBLIC_ROUTE_SEGMENTS.orders}/:path*`,
      ]),
    );
  });
});
