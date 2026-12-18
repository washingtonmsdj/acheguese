import { describe, expect, it } from "vitest";
import {
  resolveOptionalSafeInternalPath,
  resolveSafeHttpUrl,
  resolveSafeInternalPath,
} from "../safeRedirect";

describe("resolveSafeInternalPath", () => {
  it("keeps relative application paths", () => {
    expect(resolveSafeInternalPath("/central?tab=orders#today")).toBe("/central?tab=orders#today");
  });

  it("converts same-origin absolute URLs to router paths", () => {
    expect(resolveSafeInternalPath(`${window.location.origin}/central/motoboy/entregas`)).toBe(
      "/central/motoboy/entregas",
    );
  });

  it("blocks external and protocol-relative redirects", () => {
    expect(resolveSafeInternalPath("https://example.com/phishing")).toBe("/");
    expect(resolveSafeInternalPath("//example.com/phishing")).toBe("/");
  });

  it("fails closed for encoded control characters anywhere in the destination", () => {
    // Resíduo onda 294A: só o rótulo de retorno foi endurecido; o destino
    // aceitava %00/%0d%0a (inclusive dupla codificação e query/hash), que um
    // consumidor que decodifica de novo transforma em controle real.
    expect(resolveSafeInternalPath("/%00abc")).toBe("/");
    expect(resolveSafeInternalPath("/central%0d%0aSet-Cookie:x")).toBe("/");
    expect(resolveSafeInternalPath("/central?next=%00")).toBe("/");
    expect(resolveSafeInternalPath("/central#%7f")).toBe("/");
    expect(resolveSafeInternalPath("/%2500abc")).toBe("/");
    expect(resolveSafeInternalPath("/central?x=%252500")).toBe("/");
    expect(resolveSafeInternalPath(`${window.location.origin}/%00abc`)).toBe("/");
    expect(resolveOptionalSafeInternalPath("/central?next=%09")).toBeNull();
    // Fallback envenenado também não pode virar destino.
    expect(resolveSafeInternalPath("https://example.com/phishing", "/%00abc")).toBe("/");
  });

  it("keeps legitimate percent-encoded text in internal paths", () => {
    expect(resolveSafeInternalPath("/busca?q=caf%C3%A9%20central")).toBe(
      "/busca?q=caf%C3%A9%20central",
    );
    expect(resolveSafeInternalPath("/empresas/padaria%20central")).toBe(
      "/empresas/padaria%20central",
    );
  });
});

describe("resolveOptionalSafeInternalPath", () => {
  it("returns safe internal routes without inventing a fallback", () => {
    expect(resolveOptionalSafeInternalPath("/mapa?lat=-12.9&lng=-38.5#resultado")).toBe(
      "/mapa?lat=-12.9&lng=-38.5#resultado",
    );
    expect(
      resolveOptionalSafeInternalPath(`${window.location.origin}/empresas/padaria-central`),
    ).toBe("/empresas/padaria-central");
  });

  it("fails closed for unsafe, external or malformed routes", () => {
    expect(resolveOptionalSafeInternalPath("https://example.com/phishing")).toBeNull();
    expect(resolveOptionalSafeInternalPath("//example.com/phishing")).toBeNull();
    expect(resolveOptionalSafeInternalPath("javascript:alert(1)")).toBeNull();
    expect(resolveOptionalSafeInternalPath("/%2f%2fevil.example/path")).toBeNull();
    expect(resolveOptionalSafeInternalPath("/safe\\evil")).toBeNull();
    expect(resolveOptionalSafeInternalPath(null)).toBeNull();
  });
});

describe("resolveSafeHttpUrl", () => {
  it("normalizes host-only URLs to HTTPS", () => {
    expect(resolveSafeHttpUrl("example.com/path")).toBe("https://example.com/path");
    expect(resolveSafeHttpUrl("http://example.com")).toBe("https://example.com/");
  });

  it("blocks non-HTTP, relative, protocol-relative and control-character URLs", () => {
    expect(resolveSafeHttpUrl("javascript:alert(1)")).toBeNull();
    expect(resolveSafeHttpUrl("/internal")).toBeNull();
    expect(resolveSafeHttpUrl("//example.com")).toBeNull();
    expect(resolveSafeHttpUrl("example.com/\npath")).toBeNull();
  });

  it("keeps encoded line breaks in external message links", () => {
    // O bloqueio de controle codificado é só do destino interno (retorno
    // auth); link externo de mensagem com %0a legítimo não pode quebrar.
    expect(resolveSafeHttpUrl("https://wa.me/5571999999999?text=ola%0Amundo")).toBe(
      "https://wa.me/5571999999999?text=ola%0Amundo",
    );
  });
});