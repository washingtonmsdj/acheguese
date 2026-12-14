import { describe, expect, it } from "vitest";

import { resolveSeoPolicy } from "@/core/routing/seo/territorialSeoPolicy";

const PUBLIC_ROBOTS =
  "index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1";

describe("resolveSeoPolicy", () => {
  it("keeps territory-first public entity pages self-canonical and indexable", () => {
    const businessPath = "/ba/salvador/pituba/empresas/padaria-x";

    expect(resolveSeoPolicy(businessPath)).toEqual({
      canonicalPath: businessPath,
      robots: PUBLIC_ROBOTS,
    });
  });

  it("keeps territory-first public module pages self-canonical", () => {
    for (const path of [
      "/ba/salvador/pituba/empresas",
      "/ba/salvador/pituba/mapa",
      "/ba/salvador/pituba/perto-de-mim",
      "/ba/salvador/pituba/busca",
      // Ativos desde 2026-12-13 (decisao do dono: o portal Nordeste e a
      // verdade; gastronomia/servicos/eventos sao areas publicas do portal).
      "/ba/salvador/pituba/gastronomia",
      "/ba/salvador/pituba/gastronomia/pizzaria-x",
      "/ba/salvador/pituba/servicos",
      "/ba/salvador/pituba/eventos",
    ]) {
      expect(resolveSeoPolicy(path)).toEqual({
        canonicalPath: path,
        robots: PUBLIC_ROBOTS,
      });
    }
  });

  it("keeps paused product modules noindex, same gate as the sitemap", () => {
    // mobilidade/comunidade/vagas/classificados/educacao/
    // pontos-turisticos seguem paused no registry:
    // banner dentro do layout territorial nao pode sair indexavel.
    // Ao ativar no registry, a mesma rota volta a index sem editar SEO.
    for (const path of [
      "/ba/salvador/pituba/mobilidade",
      "/ba/salvador/pituba/vagas",
      "/ba/salvador/pituba/classificados",
      "/ba/salvador/pituba/educacao",
      "/ba/salvador/pituba/pontos-turisticos",
      "/ba/salvador/pituba/alertas",
      "/ba/salvador/pituba/achados-perdidos",
    ]) {
      expect(resolveSeoPolicy(path)).toEqual({
        canonicalPath: path,
        robots: "noindex, follow",
      });
    }
  });

  it("keeps Community noindex inside the territorial hierarchy", () => {
    for (const path of [
      "/ba/salvador/pituba/comunidade",
      "/ba/salvador/pituba/comunidade/feed",
      "/ba/salvador/pituba/comunidade/grupos",
      "/ba/salvador/complexo-do-nordeste-de-amaralina/comunidade",
    ]) {
      expect(resolveSeoPolicy(path)).toEqual({
        canonicalPath: path,
        robots: "noindex, follow",
      });
    }
  });

  it("does not turn retired module-first URLs into a new canonical target", () => {
    const retired = "/empresas/ba/salvador/pituba/padaria-x";
    expect(resolveSeoPolicy(retired)).toEqual({
      canonicalPath: retired,
      robots: PUBLIC_ROBOTS,
    });
  });

  it("normalizes trailing slash and ignores query/hash in the canonical path", () => {
    expect(resolveSeoPolicy("/ba/salvador/pituba/mapa/?camada=empresas#top")).toEqual({
      canonicalPath: "/ba/salvador/pituba/mapa",
      robots: PUBLIC_ROBOTS,
    });
  });
});
