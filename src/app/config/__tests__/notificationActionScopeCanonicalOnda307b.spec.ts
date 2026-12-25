import { describe, expect, it } from "vitest";
import {
  NOTIFICATION_FALLBACK_ACTION_LABEL,
  NOTIFICATION_INBOX_PATH,
  resolveNotificationActionTarget,
} from "../notificationActionScope";

// Onda 307B: a classificação do destino precisa enxergar o caminho que o
// navegador/roteador realmente abre. Espaço à esquerda, caixa alta,
// dot-segments e letra codificada não podem levar a notificação para um
// módulo pausado nem para fora do app disfarçado de link interno.
describe("notification action canonicalization (onda 307B)", () => {
  it.each([
    " /mobilidade/buscando/ride-1",
    "\t/mobilidade/buscando/ride-1",
    "/MOBILIDADE/buscando/ride-1",
    "/Ba/Salvador/Mobilidade/buscando/ride-1",
    "/./mobilidade/buscando/ride-1",
    "/conta/../mobilidade/buscando/ride-1",
    "/%2e/mobilidade/buscando/ride-1",
    "/conta/%2e%2e/mobilidade/buscando/ride-1",
    "/%6dobilidade/buscando/ride-1",
    "/mobi\tlidade/buscando/ride-1",
    "/classificados/item-1 ",
    " /planos",
    "/./planos",
  ])("falls back for disguised paused destination %j", (href) => {
    expect(resolveNotificationActionTarget(href, "Abrir")).toMatchObject({
      href: NOTIFICATION_INBOX_PATH,
      label: NOTIFICATION_FALLBACK_ACTION_LABEL,
    });
  });

  it.each([
    "//evil.example.com/phish",
    "/\\evil.example.com/phish",
    "/%2fevil.example.com/phish",
    "/central%2fmotorista/corridas",
    "/mobilidade%5cbuscando",
  ])("falls back instead of exposing unsafe internal-looking %j", (href) => {
    expect(resolveNotificationActionTarget(href, "Abrir")).toMatchObject({
      href: NOTIFICATION_INBOX_PATH,
      label: NOTIFICATION_FALLBACK_ACTION_LABEL,
    });
  });

  it("keeps active destinations, trimming only surrounding whitespace", () => {
    expect(resolveNotificationActionTarget(" /conta/seguranca ", "Segurança")).toEqual({
      href: "/conta/seguranca",
      label: "Segurança",
      surface: undefined,
    });
    expect(
      resolveNotificationActionTarget("/central/empresas/Business-1", "Abrir"),
    ).toEqual({
      href: "/central/empresas/Business-1",
      label: "Abrir",
      surface: "business",
    });
    expect(
      resolveNotificationActionTarget(" https://example.com/help ", "Ajuda"),
    ).toEqual({ href: "https://example.com/help", label: "Ajuda" });
  });

  it("exposes no action for blank URL or blank label", () => {
    expect(resolveNotificationActionTarget("   ", "Abrir")).toBeNull();
    expect(resolveNotificationActionTarget("/conta/seguranca", "   ")).toBeNull();
  });
});
