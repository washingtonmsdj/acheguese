import { describe, expect, it } from "vitest";

import { resolveSeoPolicy } from "@/core/routing/seo/territorialSeoPolicy";

// Onda 20: subsuperficies operacionais da mobilidade (painel do
// passageiro/motorista/motoboy, busca em andamento, historico pessoal,
// contatos de emergencia) sao telas logadas com dados pessoais. A policy
// territorial resolvia robots so pelo slug do modulo: com a mobilidade
// pausada saiam "noindex, follow" e, na ativacao pelo dono, virariam
// "index, follow" — painel com ganhos/corridas indexavel. O override
// operacional vem antes do gate de lifecycle: noindex, nofollow sempre,
// enquanto a landing publica do modulo segue o gate.
describe("resolveSeoPolicy — subsuperficies operacionais da mobilidade (onda 20)", () => {
  it("forca noindex, nofollow nas subsuperficies operacionais territoriais", () => {
    for (const path of [
      "/ba/salvador/pituba/mobilidade/passageiro",
      "/ba/salvador/pituba/mobilidade/passageiro/corridas",
      "/ba/salvador/pituba/mobilidade/motorista",
      "/ba/salvador/pituba/mobilidade/motorista/perfil",
      "/ba/salvador/pituba/mobilidade/motoboy",
      "/ba/salvador/pituba/mobilidade/buscando/ride-123",
      "/ba/salvador/pituba/mobilidade/historico",
      "/ba/salvador/pituba/mobilidade/contatos-emergencia",
    ]) {
      expect(resolveSeoPolicy(path)).toEqual({
        canonicalPath: path,
        robots: "noindex, nofollow",
      });
    }
  });

  it("forca noindex, nofollow tambem no formato module-first", () => {
    for (const path of [
      "/mobilidade/passageiro",
      "/mobilidade/motorista/perfil",
      "/mobilidade/motoboy",
    ]) {
      expect(resolveSeoPolicy(path)).toEqual({
        canonicalPath: path,
        robots: "noindex, nofollow",
      });
    }
  });

  it("landing publica da mobilidade segue o gate do modulo (pausado: noindex, follow)", () => {
    expect(resolveSeoPolicy("/ba/salvador/pituba/mobilidade")).toEqual({
      canonicalPath: "/ba/salvador/pituba/mobilidade",
      robots: "noindex, follow",
    });
    expect(resolveSeoPolicy("/mobilidade")).toEqual({
      canonicalPath: "/mobilidade",
      robots: "noindex, follow",
    });
  });

  it("segmento operacional fora da mobilidade nao dispara o override", () => {
    // "historico" so e operacional depois do slug de mobilidade; outras
    // superficies seguem a regra normal (empresas ativa = indexavel).
    expect(
      resolveSeoPolicy("/ba/salvador/pituba/empresas/historico").robots,
    ).toContain("index");
  });
});
