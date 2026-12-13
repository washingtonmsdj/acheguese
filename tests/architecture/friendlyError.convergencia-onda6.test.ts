import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { AuthError } from "@/core/auth/services/types";
import { CommentError } from "@/core/comments/types";
import { getErrorDetails, getFriendlyErrorMessage } from "@/shared/utils/friendlyError";

/**
 * Trava da onda erros-6: `statusCode` só existe no núcleo.
 * Erros de domínio (AuthError, CommentError) expõem `status`, o mesmo
 * nome que `getErrorDetails` lê; provedor externo que ainda manda
 * `statusCode` é traduzido uma vez só, dentro de friendlyError.
 * CommentError tem uma classe só (types.ts) — mutations re-exporta.
 */
function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    if (!/\.(ts|tsx)$/.test(entry)) return [];
    if (/\.(test|spec)\.(ts|tsx)$/.test(entry)) return [];
    return [path];
  });
}

describe("convergência onda6 — statusCode só no núcleo getErrorDetails", () => {
  it("nenhum arquivo de produção fora do núcleo usa statusCode", () => {
    const offenders = sourceFiles("src").filter(
      (path) =>
        !path.replace(/\\/g, "/").endsWith("src/shared/utils/friendlyError.ts") &&
        readFileSync(path, "utf8").includes("statusCode"),
    );
    expect(offenders).toEqual([]);
  });

  it("CommentError é uma classe só: mutations re-exporta a de types", () => {
    const mutations = readFileSync(
      "src/core/comments/services/comments.mutations.ts",
      "utf8",
    );
    expect(mutations).toContain('import { CommentError } from "../types"');
    expect(mutations).toContain("export { CommentError };");
    expect(mutations).not.toMatch(/class\s+CommentError/);
  });

  it("AuthError e CommentError expõem status lido pelo núcleo", () => {
    const auth = new AuthError("session expired", "RECOVERY_SESSION_REQUIRED", 401);
    expect(auth.status).toBe(401);
    expect(getErrorDetails(auth)).toEqual({
      message: "session expired",
      code: "RECOVERY_SESSION_REQUIRED",
      status: 401,
      details: "",
      hint: "",
    });
    expect(getFriendlyErrorMessage(auth)).toContain("sessão expirou");

    const comment = new CommentError("slow down", "RATE_LIMIT", 429);
    expect(comment.status).toBe(429);
    expect(comment).toBeInstanceOf(CommentError);
    expect(getErrorDetails(comment).status).toBe(429);
    expect(getFriendlyErrorMessage(comment)).toContain("Muitas tentativas");

    // Padrão do AuthError continua 400.
    expect(new AuthError("x", "Y").status).toBe(400);
  });

  it("statusCode de provedor externo segue traduzido no núcleo", () => {
    expect(getErrorDetails({ message: "x", statusCode: 503 }).status).toBe(503);
    expect(getFriendlyErrorMessage({ message: "x", statusCode: 503 })).toContain(
      "indisponível",
    );
  });
});
