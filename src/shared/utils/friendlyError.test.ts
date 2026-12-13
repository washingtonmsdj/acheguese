import { describe, expect, it } from "vitest";
import { getFriendlyErrorMessage } from "./friendlyError";

describe("getFriendlyErrorMessage", () => {
  it("erro técnico de banco nunca chega cru", () => {
    expect(
      getFriendlyErrorMessage(
        { message: 'duplicate key value violates unique constraint "posts_pkey"', code: "23505" },
        "Falha ao publicar",
      ),
    ).toBe("Isso já existe. Confira os dados e tente novamente.");
    expect(
      getFriendlyErrorMessage({ message: "relation \"groups\" does not exist" }, "Falha ao entrar"),
    ).toBe("Falha ao entrar");
    expect(
      getFriendlyErrorMessage(
        { message: "new row violates row-level security policy for table \"reports\"", code: "42501" },
        "Falha ao denunciar",
      ),
    ).toContain("permissão");
  });

  it("rede, limite e sessão têm mensagem acionável", () => {
    expect(getFriendlyErrorMessage(new Error("Failed to fetch"))).toContain("Sem conexão");
    expect(getFriendlyErrorMessage({ message: "Too Many Requests", status: 429 })).toContain(
      "Muitas tentativas",
    );
    expect(getFriendlyErrorMessage({ message: "JWT expired", status: 401 })).toContain(
      "sessão expirou",
    );
    expect(getFriendlyErrorMessage({ message: "Payload too large", status: 413 })).toContain(
      "grande demais",
    );
  });

  it("registro sumido e dado inválido", () => {
    expect(getFriendlyErrorMessage({ message: "JSON object requested, 0 rows", code: "PGRST116" })).toContain(
      "Não encontramos",
    );
    expect(
      getFriendlyErrorMessage({ message: "invalid input syntax for type uuid", code: "22P02" }),
    ).toContain("não é válido");
  });

  it("mensagem PT-BR do próprio código é preservada", () => {
    expect(getFriendlyErrorMessage(new Error("Você já denunciou este post."))).toBe(
      "Você já denunciou este post.",
    );
    expect(getFriendlyErrorMessage(new Error("Informe um motivo para continuar"))).toBe(
      "Informe um motivo para continuar",
    );
  });

  it("inglês desconhecido e vazio caem no fallback da tela", () => {
    expect(getFriendlyErrorMessage(new Error("Something went sideways"), "Erro ao sair")).toBe(
      "Erro ao sair",
    );
    expect(getFriendlyErrorMessage(null, "Erro ao sair")).toBe("Erro ao sair");
    expect(getFriendlyErrorMessage({}, "Erro ao sair")).toBe("Erro ao sair");
    expect(getFriendlyErrorMessage("[object Object]", "Erro ao sair")).toBe("Erro ao sair");
  });
});
