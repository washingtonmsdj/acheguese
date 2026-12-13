import { describe, expect, it } from "vitest";

import {
  isPublicRuntimeRoute,
  requiresPreContextAuthentication,
} from "../authRequiredRuntimeRoutes";

describe("requiresPreContextAuthentication", () => {
  it.each([
    "/conta",
    "/conta/seguranca",
    "/conta/editar/00000000-0000-0000-0000-000000000000",
    "/mensagens",
    "/mensagens/business/thread-1",
    "/central",
    "/central/empresas",
    "/notificacoes",
    "/settings/email-logs",
    "/empresas/cadastrar",
  ])("recognizes protected bootstrap path %s", (pathname) => {
    expect(requiresPreContextAuthentication(pathname)).toBe(true);
  });

  it.each([
    "/",
    "/login",
    "/empresas",
    "/mapa",
    "/perto-de-mim",
    "/busca",
    "/sobre",
    "/contato",
  ])("does not preempt public/session-only path %s", (pathname) => {
    expect(requiresPreContextAuthentication(pathname)).toBe(false);
  });
});

describe("isPublicRuntimeRoute", () => {
  it.each([
    "/",
    "/como-funciona",
    "/sobre",
    "/termos",
    "/privacidade",
    "/dpo",
    "/servicos",
    "/comercio",
    "/gastronomia",
    "/gastronomia/pizzaria-x",
    "/home-nordeste",
    "/home-nordeste/comercio",
    "/home-nordeste/gastronomia/pizzaria-x",
  ])("publico sem runtime contextual %s", (pathname) => {
    expect(isPublicRuntimeRoute(pathname)).toBe(true);
  });

  it.each([
    "/gastronomia/favoritos",
    "/gastronomia/pedidos",
    "/gastronomia/pedidos/order-1",
    "/gastronomia/pizzaria-x/cardapio",
    "/home-nordeste/gastronomia/favoritos",
    "/home-nordeste/lixo/profundo",
    "/conta",
    "/central",
    "/empresas",
    "/mapa",
    "/login",
  ])(
    "fora do ramo publico %s",
    (pathname) => {
      expect(isPublicRuntimeRoute(pathname)).toBe(false);
    },
  );
});
