import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { getFriendlyErrorMessage } from "./friendlyError";

/**
 * Trava da onda erros-8: exibição nunca lê `.message`/`.code` de erro cru
 * nem usa extractErrorMessage (extração crua, uso interno) em hook/
 * componente/página. Exibição passa por getFriendlyErrorMessage.
 * Exceções conscientes:
 * - ErrorBoundary/EventsErrorBoundary: detalhe só em import.meta.env.DEV.
 * - form.tsx: mensagem de validação RHF/zod já em PT-BR do próprio código.
 * - maps: event.error.message é casamento interno, não exibição.
 * - extractErrorMessage em log/casamento: useCadastro (resolve campo),
 *   useLocation/useVerifications/useAddressInput (logger),
 *   EditarEmpresa/EditarServico (logError), useValidatedForm (primeira
 *   mensagem de validação zod, já PT-BR).
 */
const DISPLAY_ALLOWLIST = new Set([
  "src/shared/components/errors/ErrorBoundary.tsx",
  "src/modules/community-events/components/EventsErrorBoundary.tsx",
  "src/shared/components/ui/form.tsx",
  "src/core/maps/components/MiniMap.tsx",
  "src/core/maps/components/v3/MapLibreAdapterRuntime.tsx",
  "src/core/maps/components/v3/MapLibrePassiveRuntime.tsx",
  // getErrors mapeia formState.errors (validação PT-BR), não erro de provedor.
  "src/modules/business/pages/EditarEmpresaPage.tsx",
]);

const EXTRACT_ALLOWLIST = new Set([
  "src/app/features/onboarding/hooks/useCadastro.ts",
  "src/core/location/hooks/useLocation.ts",
  "src/core/verification/hooks/useVerifications.ts",
  "src/modules/mobility/hooks/useAddressInput.ts",
  "src/modules/business/pages/EditarEmpresaPage.tsx",
  "src/modules/professionals/services/pages/EditarServicoPage.tsx",
  "src/shared/hooks/useValidatedForm.ts",
]);

// error?.message, edit.error?.message, {error.message}, error={x.error.message}
// Singular "error" (provedor/mutation); plural "errors.*" é validação de
// formulário RHF/zod já em PT-BR, fora da classe.
const RAW_DISPLAY =
  /\berror\?\.\s*message\b|\.error\?\.\s*message\b|\{\s*error\.(?:message|code)\s*\}|description:\s*error\.(?:message|code)\b/;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    if (!/\.(ts|tsx)$/.test(entry)) return [];
    if (/\.(test|spec)\.(ts|tsx)$/.test(entry)) return [];
    return [path];
  });
}

describe("exibição onda8 — message/code cru nunca na tela", () => {
  it("nenhum .tsx exibe error.message/error.code fora da allowlist", () => {
    const offenders = sourceFiles("src").filter(
      (path) =>
        path.endsWith(".tsx") &&
        !DISPLAY_ALLOWLIST.has(path) &&
        RAW_DISPLAY.test(readFileSync(path, "utf8")),
    );
    expect(offenders).toEqual([]);
  });

  it("hook/componente/página não usa extractErrorMessage fora de log/casamento", () => {
    const offenders = sourceFiles("src").filter(
      (path) =>
        /\/(hooks|components|pages)\//.test(path) &&
        !EXTRACT_ALLOWLIST.has(path) &&
        readFileSync(path, "utf8").includes("extractErrorMessage"),
    );
    expect(offenders).toEqual([]);
  });

  it("barreira traduz técnico e preserva PT-BR de negócio", () => {
    expect(
      getFriendlyErrorMessage(
        { message: 'duplicate key value violates unique constraint "x"', code: "23505" },
        "fallback",
      ),
    ).toContain("já existe");
    expect(getFriendlyErrorMessage(new Error("Failed to fetch"), "fallback")).toContain(
      "Sem conexão",
    );
    expect(
      getFriendlyErrorMessage(new Error("Informe um endereço válido."), "fallback"),
    ).toBe("Informe um endereço válido.");
    expect(getFriendlyErrorMessage(null, "fallback")).toBe("fallback");
  });
});
