/**
 * Onda 285A — Empresas/Gestor: contato, redes sociais e links publicos.
 *
 * Defeitos provados na base efaa193:
 * 1. ExtrasStep de EDICAO nao recebia/mostrava erros (a de criacao
 *    mostrava): site invalido + Salvar = nada visivel acontecia.
 * 2. Schema aceitava qualquer texto em instagram/facebook e qualquer
 *    protocolo em website (javascript:, data:): salvava com sucesso e
 *    o link publico simplesmente nao aparecia (builder devolve null).
 * 3. sanitizePhone descartava "+55 71 99999-9999" (13 digitos).
 */
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ExtrasStep } from "@/modules/business/components/edit/ExtrasStep";
import { updateBusinessSchema } from "@/shared/schemas/business/businessSchemas";
import { sanitizePhone } from "@/shared/utils/sanitization";

const parse = (patch: Record<string, unknown>) =>
  updateBusinessSchema.safeParse(patch);

describe("schema de contato/links (SSOT)", () => {
  it("recusa website sem http/https, inclusive javascript:/data:", () => {
    for (const website of [
      "www.empresa.com.br",
      "javascript:alert(1)",
      "data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==",
      "ftp://empresa.com.br",
    ]) {
      const result = parse({ website });
      expect(result.success, website).toBe(false);
      if (!result.success) {
        expect(
          result.error.issues.some((issue) => issue.path[0] === "website"),
        ).toBe(true);
      }
    }
    expect(parse({ website: "https://empresa.com.br" }).success).toBe(true);
    expect(parse({ website: "" }).success).toBe(true);
  });

  it("recusa rede social que o link publico nao consegue montar", () => {
    for (const patch of [
      { instagram: "@@@ lixo com espacos" },
      { instagram: "https://evil.example/empresa" },
      { instagram: "javascript:alert(1)" },
      { facebook: "https://evil.example/empresa" },
      { facebook: "pagina com espacos!" },
    ]) {
      expect(parse(patch).success, JSON.stringify(patch)).toBe(false);
    }
  });

  it("aceita handle, @handle e URL do host certo", () => {
    expect(parse({ instagram: "@empresa.teste" }).success).toBe(true);
    expect(
      parse({ instagram: "https://www.instagram.com/empresa.teste/" }).success,
    ).toBe(true);
    expect(parse({ facebook: "facebook.com/empresa.teste" }).success).toBe(
      true,
    );
    expect(parse({ instagram: "", facebook: "" }).success).toBe(true);
  });
});

describe("sanitizePhone", () => {
  it("aceita codigo do pais +55 em vez de descartar o contato", () => {
    expect(sanitizePhone("+55 71 99999-9999")).toBe("(71) 99999-9999");
    expect(sanitizePhone("5571999999999")).toBe("(71) 99999-9999");
    expect(sanitizePhone("(71) 99999-9999")).toBe("(71) 99999-9999");
    expect(sanitizePhone("123")).toBeUndefined();
  });
});

describe("ExtrasStep (edicao)", () => {
  it("mostra o erro de validacao de cada canal digital", () => {
    render(
      <ExtrasStep
        capaPreview={null}
        capaRef={{ current: null }}
        onCapaChange={vi.fn()}
        website="www.empresa.com.br"
        onWebsiteChange={vi.fn()}
        instagram="@@@ lixo"
        onInstagramChange={vi.fn()}
        facebook=""
        onFacebookChange={vi.fn()}
        selectedPagamentos={[]}
        onPagamentosChange={vi.fn()}
        errors={{
          website: "URL deve comecar com https://",
          instagram: "Instagram invalido",
        }}
        especialidades=""
        onEspecialidadesChange={vi.fn()}
        facilidades=""
        onFacilidadesChange={vi.fn()}
        saving={false}
        onBack={vi.fn()}
        onSave={vi.fn()}
      />,
    );

    expect(screen.getByText("URL deve comecar com https://")).toBeInTheDocument();
    expect(screen.getByText("Instagram invalido")).toBeInTheDocument();
  });
});
