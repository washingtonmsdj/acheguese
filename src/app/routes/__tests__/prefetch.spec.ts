import { describe, expect, it } from "vitest";

import {
  getActiveWarmupHrefs,
  getPrefetchSurfaceForHref,
  normalizePrefetchPath,
} from "../prefetch";

describe("route prefetch canonical lifecycle", () => {
  it("warms only the active MVP domain and horizontal capabilities", () => {
    expect(getActiveWarmupHrefs()).toEqual([
      "/empresas",
      "/mapa",
      "/perto-de-mim",
      "/busca",
    ]);
  });

  it("normaliza query e hash antes de casar a rota", () => {
    expect(normalizePrefetchPath("/empresas#lista")).toBe("/empresas");
    expect(normalizePrefetchPath("/empresas/?q=padaria#lista")).toBe(
      "/empresas/",
    );
    expect(normalizePrefetchPath("  /mapa#territorio  ")).toBe("/mapa");
  });

  it("resolve a mesma superfície para variantes do mesmo destino", () => {
    expect(getPrefetchSurfaceForHref("/empresas#lista")).toBe("empresas");
    expect(getPrefetchSurfaceForHref("/empresas/?q=padaria")).toBe(
      "empresas",
    );
    expect(getPrefetchSurfaceForHref("/ba/salvador/empresas#lista")).toBe(
      "empresas",
    );
    expect(getPrefetchSurfaceForHref("/login#entrar")).toBeNull();
  });
});
