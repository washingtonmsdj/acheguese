import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { getCommunicationErrorMessage } from "@/core/communication-territorial/utils/communicationErrorMessages";
import { extractErrorMessage, getErrorDetails } from "@/shared/utils/friendlyError";

/**
 * Trava da onda erros-7: extração manual de code/message converge no
 * núcleo. Nada de `instanceof Error ? x.message`, cast
 * `as { code/message }`, `(x as Error).message` nem função local
 * extractErrorMessage/getErrorDetails fora de friendlyError.
 * Exceções conscientes: code numérico de geolocalização (1/2/3) em
 * GeolocationService/useGeolocationTracking — o núcleo só devolve code
 * string; e o type guard isSupabaseError, que define o formato.
 */
const ALLOWLIST = new Set([
  "src/shared/utils/friendlyError.ts",
  "src/shared/services/GeolocationService.ts",
  "src/core/tracking/hooks/useGeolocationTracking.ts",
  "src/shared/types/supabase.types.ts",
]);

const MANUAL_EXTRACTION =
  /\binstanceof Error \? \w+\.message|\bas \{ (?:code|message)\b|\(\w+ as Error\)\??\.message|\bfunction (?:extractErrorMessage|getErrorDetails)\b|\bstatic getErrorDetails\b/;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    if (!/\.(ts|tsx)$/.test(entry)) return [];
    if (/\.(test|spec)\.(ts|tsx)$/.test(entry)) return [];
    return [path];
  });
}

describe("convergência onda7 — extração manual só no núcleo", () => {
  it("nenhum arquivo fora da allowlist extrai code/message na mão", () => {
    const offenders = sourceFiles("src").filter(
      (path) =>
        !ALLOWLIST.has(path.replace(/\\/g, "/")) &&
        MANUAL_EXTRACTION.test(readFileSync(path, "utf8")),
    );
    expect(offenders).toEqual([]);
  });

  it("extractErrorMessage cobre Error, string e objeto plano do provedor", () => {
    expect(extractErrorMessage(new Error("boom"))).toBe("boom");
    expect(extractErrorMessage("erro solto")).toBe("erro solto");
    // Objeto plano Supabase: instanceof Error perdia e virava [object Object].
    expect(
      extractErrorMessage({ message: "duplicate key", code: "23505" }),
    ).toBe("duplicate key");
    expect(extractErrorMessage(null)).toBe("");
    expect(extractErrorMessage(undefined, "fallback")).toBe("fallback");
    expect(extractErrorMessage({ code: "23505" }, "fallback")).toBe(
      "fallback",
    );
    expect(extractErrorMessage(42)).toBe("42");
  });

  it("getErrorDetails lê details/hint do PostgREST", () => {
    expect(
      getErrorDetails({
        message: "relation x does not exist",
        code: "42P01",
        details: "detalhe",
        hint: "dica",
      }),
    ).toEqual({
      message: "relation x does not exist",
      code: "42P01",
      status: null,
      details: "detalhe",
      hint: "dica",
    });
    expect(getErrorDetails({ message: "x", details: 7 }).details).toBe("");
  });

  it("mapa de comunicação casa erro em objeto plano (antes: fallback)", () => {
    expect(
      getCommunicationErrorMessage(
        { message: "admin_required", code: "42501" },
        "fallback",
      ),
    ).toContain("administradores");
    expect(getCommunicationErrorMessage({ code: "42501" }, "fallback")).toBe(
      "fallback",
    );
  });
});
