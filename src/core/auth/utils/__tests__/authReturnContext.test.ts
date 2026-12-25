import { describe, expect, it } from "vitest";

import { getAuthReturnContext } from "@/core/auth/utils/authReturnContext";
import { resolveSafeInternalPath } from "@/shared/utils/safeRedirect";

const GENERIC = { label: "onde parou", kind: "generic" } as const;

describe("getAuthReturnContext — slug premium ilegível degrada sem crash nem label inventado", () => {
  it("preserva slug legível, inclusive UTF-8 percent-encoded válido", () => {
    expect(getAuthReturnContext("/p/padaria-da-esquina")).toEqual({
      label: "Padaria da Esquina",
      kind: "business",
    });
    expect(getAuthReturnContext("/p/caf%C3%A9-central")).toEqual({
      label: "Café Central",
      kind: "business",
    });
    expect(getAuthReturnContext("/p/loja-100%25-natural")).toEqual({
      label: "Loja 100% Natural",
      kind: "business",
    });
  });

  it("percent-encoding malformado não lança URIError: contexto genérico", () => {
    expect(() => getAuthReturnContext("/p/%E0%A4%A")).not.toThrow();
    expect(getAuthReturnContext("/p/%E0%A4%A")).toEqual(GENERIC);
    expect(getAuthReturnContext("/p/%")).toEqual(GENERIC);
    expect(getAuthReturnContext("/p/%C3")).toEqual(GENERIC);
  });

  it("resolveSafeInternalPath já barra o malformado simples antes do render", () => {
    expect(resolveSafeInternalPath("/p/%E0%A4%A", "/")).toBe("/");
    expect(getAuthReturnContext(resolveSafeInternalPath("/p/%E0%A4%A", "/"))).toEqual(GENERIC);
  });

  it("dupla/tripla codificação passa pelo safeRedirect, mas não vira label codificado", () => {
    for (const path of ["/p/%2541%2542", "/p/%2525E0%2525A4%2525A", "/p/loja-%2520x"]) {
      // Pré-condição do defeito: o destino é aceito como interno seguro…
      expect(resolveSafeInternalPath(path, "/")).toBe(path);
      // …mas o label não pode exibir o resíduo percent-encoded como nome.
      expect(getAuthReturnContext(path)).toEqual(GENERIC);
    }
  });

  it("caractere de controle ou separador decodificado não vira label", () => {
    for (const path of ["/p/%00abc", "/p/%0Aabc", "/p/a%2Fb", "/p/a%5Cb"]) {
      expect(getAuthReturnContext(path)).toEqual(GENERIC);
    }
    // Controle codificado agora reprova no safeRedirect (fallback seguro).
    expect(resolveSafeInternalPath("/p/%00abc", "/")).toBe("/");
    expect(getAuthReturnContext(resolveSafeInternalPath("/p/%00abc", "/"))).toEqual(GENERIC);
  });

  it("slug sem palavra legível continua genérico", () => {
    expect(getAuthReturnContext("/p/---")).toEqual(GENERIC);
    expect(getAuthReturnContext("/p/%20%20")).toEqual(GENERIC);
  });
});
