/**
 * #50 T1 — contrato de rota do módulo professionals.
 * As páginas do módulo navegam por professionalPublicRoutes (core) e
 * centralRoutes; esta spec fixa o contrato que /servicos promete:
 * home, cadastro, listagem territorial e detalhe por slug.
 */
import { describe, expect, it } from "vitest";

import { professionalPublicRoutes } from "@/core/professional/routes/professionalPublicRoutes";
import { centralRoutes } from "@/core/routing/config/centralRoutes";

describe("contrato de rota /servicos", () => {
  it("home e cadastro são os caminhos públicos canônicos", () => {
    expect(professionalPublicRoutes.home()).toBe("/servicos");
    expect(professionalPublicRoutes.register()).toBe("/servicos/cadastrar");
    expect(centralRoutes.servicos.create).toBe(
      professionalPublicRoutes.register(),
    );
  });

  it("listagem e detalhe territoriais seguem /:state/:city/servicos[/profissional/:slug]", () => {
    expect(
      professionalPublicRoutes.list({ state: "BA", city: "Salvador" }),
    ).toBe("/ba/salvador/servicos");
    expect(
      professionalPublicRoutes.detail({
        state: "BA",
        city: "Salvador",
        slug: "João Eletricista",
      }),
    ).toBe("/ba/salvador/servicos/profissional/joao-eletricista");
    expect(professionalPublicRoutes.detailRoutePath()).toBe(
      "/:state/:city/servicos/profissional/:slug",
    );
  });

  it("geographic_path canônico resolve listagem e detalhe", () => {
    expect(
      professionalPublicRoutes.listFromGeographicPath("/br/ba/salvador/pituba"),
    ).toBe("/ba/salvador/servicos");
    expect(
      professionalPublicRoutes.detailFromGeographicPath(
        "/br/ba/salvador/pituba",
        "maria-arquiteta",
      ),
    ).toBe("/ba/salvador/servicos/profissional/maria-arquiteta");
  });

  it("segmento inválido falha fechado em vez de gerar URL quebrada", () => {
    expect(() =>
      professionalPublicRoutes.detail({
        state: "ba",
        city: "salvador",
        slug: "a/b",
      }),
    ).toThrow();
    expect(() =>
      professionalPublicRoutes.list({ state: "", city: "salvador" }),
    ).toThrow();
    expect(() =>
      professionalPublicRoutes.listFromGeographicPath("/br/ba"),
    ).toThrow();
    // Preview é tolerante por desenho (UI de edição de slug).
    expect(professionalPublicRoutes.detailPreview("a/b")).toBe("");
  });

  it("edição na central fica sob /servicos/:id/editar", () => {
    expect(centralRoutes.servicos.edit("abc-123")).toBe(
      "/servicos/abc-123/editar",
    );
  });
});
