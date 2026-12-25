import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// O SW é JS puro em public/ (sem imports): extrai o bloco real de destino
// de notificação e o executa, em vez de testar uma cópia da regra.
const sw = readFileSync(join(process.cwd(), "public/sw.js"), "utf8");
const block = sw.slice(
  sw.indexOf("const ENCODED_PATH_SEPARATOR_REGEX"),
  sw.indexOf("function sendMessageToClients"),
);
// Contrato do tip: retorno é URL absoluta da própria origem (foco do
// notificationclick compara na mesma forma); o harness injeta `self` e
// remove a origem para assertar o caminho.
const ORIGIN = "https://acheguese.example";
const raw = new Function(
  "self",
  `${block}\nreturn { getLaunchSafeNotificationUrl, getNotificationUrl, getActionUrl };`,
)({ location: { origin: ORIGIN } }) as {
  getLaunchSafeNotificationUrl: (url: unknown, fallback?: string) => string;
  getNotificationUrl: (data: unknown) => string;
  getActionUrl: (action: string, data: unknown) => string;
};
const stripOrigin = (value: string) =>
  value.startsWith(ORIGIN) ? value.slice(ORIGIN.length) : value;
const getLaunchSafeNotificationUrl = (url: unknown, fallback?: string) =>
  stripOrigin(raw.getLaunchSafeNotificationUrl(url, fallback));
const getNotificationUrl = (data: unknown) =>
  stripOrigin(raw.getNotificationUrl(data));
const getActionUrl = (action: string, data: unknown) =>
  stripOrigin(raw.getActionUrl(action, data));

describe("SW notificationclick destination (onda 316B)", () => {
  it("keeps legitimate internal destinations, query and id case", () => {
    expect(getLaunchSafeNotificationUrl("/mensagens/AbC123?x=1")).toBe(
      "/mensagens/AbC123?x=1",
    );
    expect(getNotificationUrl({ type: "message", url: "/mensagens/9" })).toBe(
      "/mensagens/9",
    );
    expect(getNotificationUrl({ type: "message" })).toBe("/mensagens");
    expect(getNotificationUrl(null)).toBe("/notificacoes");
  });

  it("never opens an external or dangerous URL from the push payload", () => {
    for (const url of [
      "https://evil.example.com/phish",
      "http://evil.example.com",
      "//evil.example.com/phish",
      "/\\evil.example.com/phish",
      "/%2fevil.example.com/phish",
      "/%252fevil.example.com/phish",
      "javascript:alert(1)",
      "data:text/html,<h1>x</h1>",
      "mensagens/9",
      "   ",
      42,
      null,
      undefined,
    ]) {
      expect(getLaunchSafeNotificationUrl(url), String(url)).toBe(
        "/notificacoes",
      );
    }
    expect(
      getNotificationUrl({ type: "social", url: "https://evil.example.com" }),
    ).toBe("/notificacoes");
    expect(
      getActionUrl("accept", { acceptUrl: "https://evil.example.com" }),
    ).toBe("/notificacoes");
  });

  it("paused module stays fail-closed under disguise", () => {
    for (const url of [
      "/mobilidade/corrida/1",
      " /mobilidade/corrida/1",
      "/mobi\tlidade/corrida/1",
      "/MOBILIDADE/corrida/1",
      "/ba/salvador/mobilidade/corrida/1",
      "/./mobilidade/corrida/1",
      "/conta/../mobilidade/corrida/1",
      "/%6dobilidade/corrida/1",
      "/planos",
      "/settings/subscription",
    ]) {
      expect(getLaunchSafeNotificationUrl(url), url).toBe("/notificacoes");
    }
  });

  it("accept/decline without payload data does not throw", () => {
    expect(getActionUrl("accept", null)).toBe("/notificacoes");
    expect(getActionUrl("decline", undefined)).toBe("/notificacoes");
    expect(getActionUrl("reply", null)).toBe("/mensagens");
  });
});
