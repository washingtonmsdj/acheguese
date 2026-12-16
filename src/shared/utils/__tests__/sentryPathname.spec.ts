import { describe, expect, it } from "vitest";
import {
  sanitizePathnameForSentry,
  sanitizeUrlForSentry,
  scrubSentryEventUrls,
} from "../sentryPathname";

describe("sanitizePathnameForSentry", () => {
  it("preserva slugs comuns de rota", () => {
    expect(sanitizePathnameForSentry("/rota-inexistente")).toBe("/rota-inexistente");
    expect(sanitizePathnameForSentry("/ba/salvador/empresas")).toBe(
      "/ba/salvador/empresas",
    );
    expect(sanitizePathnameForSentry("/")).toBe("/");
    expect(sanitizePathnameForSentry("")).toBe("/");
    expect(sanitizePathnameForSentry(undefined)).toBe("/");
  });

  it("redige token após segmento que anuncia segredo", () => {
    expect(sanitizePathnameForSentry("/auth/reset/abc123secreto")).toBe(
      "/auth/reset/:token",
    );
    expect(sanitizePathnameForSentry("/convite/xyz")).toBe("/convite/:token");
    expect(sanitizePathnameForSentry("/share/curto")).toBe("/share/:token");
  });

  it("redige uuid, id numérico e hex longo", () => {
    expect(
      sanitizePathnameForSentry(
        "/pedidos/550e8400-e29b-41d4-a716-446655440000/detalhe",
      ),
    ).toBe("/pedidos/:id/detalhe");
    expect(sanitizePathnameForSentry("/pedidos/12345")).toBe("/pedidos/:id");
    expect(sanitizePathnameForSentry("/x/deadbeefcafebabe12345678")).toBe(
      "/x/:token",
    );
  });

  it("redige JWT, base64url opaco e e-mail no path", () => {
    const jwt =
      `eyJ${"a".repeat(18)}.${"b".repeat(18)}.${"c".repeat(18)}` // JWT sintetico, sem literal p/ gitleaks;
    expect(sanitizePathnameForSentry(`/callback/${jwt}`)).toBe("/callback/:token");
    expect(
      sanitizePathnameForSentry("/x/aB3dEf6hIjKlMnOpQrStUvWx"),
    ).toBe("/x/:token");
    expect(sanitizePathnameForSentry("/usuario/alguem%40exemplo.com")).toBe(
      "/usuario/:token",
    );
  });

  it("descarta query e hash mesmo com token neles", () => {
    expect(
      sanitizePathnameForSentry("/busca?token=segredo#fragmento"),
    ).toBe("/busca");
    expect(
      sanitizeUrlForSentry("https://acheguese.vercel.app/auth/reset/abc?x=1#y"),
    ).toBe("https://acheguese.vercel.app/auth/reset/:token");
  });

  it("teto de segmentos impede pathname gigante", () => {
    const long = `/${Array.from({ length: 30 }, (_, i) => `seg${i}`).join("/")}`;
    const result = sanitizePathnameForSentry(long);
    expect(result.endsWith("/:more")).toBe(true);
    expect(result.split("/").filter(Boolean)).toHaveLength(13);
  });
});

describe("scrubSentryEventUrls", () => {
  it("redige request.url, breadcrumbs de navegação, transação e extra", () => {
    const event = scrubSentryEventUrls({
      request: { url: "https://acheguese.vercel.app/pedidos/999?token=abc" },
      transaction: "/convite/segredo",
      breadcrumbs: [
        { data: { from: "/inicio", to: "/auth/reset/abc123" } },
        { data: { url: "https://acheguese.vercel.app/share/xyz" } },
        { message: "sem dados" },
      ],
      extra: { pathname: "/pedidos/550e8400-e29b-41d4-a716-446655440000" },
    });

    expect(event.request?.url).toBe("https://acheguese.vercel.app/pedidos/:id");
    expect(event.transaction).toBe("/convite/:token");
    expect(event.breadcrumbs?.[0]?.data).toEqual({
      from: "/inicio",
      to: "/auth/reset/:token",
    });
    expect(event.breadcrumbs?.[1]?.data).toEqual({
      url: "https://acheguese.vercel.app/share/:token",
    });
    expect(event.extra?.pathname).toBe("/pedidos/:id");
    expect(JSON.stringify(event)).not.toContain("segredo");
    expect(JSON.stringify(event)).not.toContain("abc123");
  });
});
