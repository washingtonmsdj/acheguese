import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

// Onda 17: a classe "fetch externo cru no cliente" foi declarada fechada
// nas ondas 9/10, mas sem trava de varredura — e o GeolocationService
// (fallback de IP duplicado do IpGeolocationService, já migrado) escapou:
// fetch cru pro ipapi.co, corpo .json() sem teto e redirect seguido.
// Esta onda migra o escapado, limita a leitura da resposta da função de
// auth e instala a trava que faltava: qualquer fetch cru novo em src/
// nasce visível aqui, e os 3 usos legítimos restantes (POST pra função
// própria do Supabase) têm a disciplina travada por arquivo.
const read = (path: string) => readFileSync(path, "utf8");

function srcSources(): { path: string; source: string }[] {
  const root = "src";
  const out: { path: string; source: string }[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry);
      if (statSync(full).isDirectory()) {
        walk(full);
      } else if (
        (entry.endsWith(".ts") || entry.endsWith(".tsx")) &&
        !entry.includes(".spec.") &&
        !entry.includes(".test.") &&
        !full.includes("__tests__")
      ) {
        out.push({ path: full, source: read(full) });
      }
    }
  };
  walk(root);
  return out;
}

// Linhas de comentário (JSDoc/bloco/linha) não executam: fora da análise,
// como nas travas das ondas 13/16.
function codeOnly(source: string): string {
  return source
    .split("\n")
    .filter((line) => {
      const trimmed = line.trim();
      return (
        !trimmed.startsWith("*") &&
        !trimmed.startsWith("/*") &&
        !trimmed.startsWith("//")
      );
    })
    .join("\n");
}

const RAW_FETCH = /(?<![\w.])fetch\s*\(/;

// Únicos arquivos autorizados a chamar fetch direto: POST pra Edge
// Function própria via buildSupabaseFunctionUrl. Provedor externo se
// chama exclusivamente pelo fetchJsonBounded/fetchTextBounded.
const RAW_FETCH_ALLOWLIST = new Set([
  "src/core/analytics/services/PublicViewTrackingService.ts",
  "src/core/auth/services/AuthService.ts",
  "src/core/privacy/services/PrivacySettingsService.ts",
]);

describe("cliente: fetch cru e corpo de resposta limitados (onda 17)", () => {
  it("nenhum arquivo de src/ chama fetch cru fora da allowlist de backend próprio", () => {
    const offenders = srcSources()
      .filter(({ source }) => RAW_FETCH.test(codeOnly(source)))
      .map(({ path }) => relative(".", path).split("\\").join("/"))
      .filter((path) => !RAW_FETCH_ALLOWLIST.has(path));
    expect(offenders).toEqual([]);
  });

  it("a allowlist é exata: os 3 arquivos existem e seguem chamando fetch", () => {
    for (const path of RAW_FETCH_ALLOWLIST) {
      expect(RAW_FETCH.test(codeOnly(read(path))), path).toBe(true);
    }
  });

  it("GeolocationService usa fetchJsonBounded pro ipapi, sem fetch cru nem .json() cru", () => {
    const source = codeOnly(read("src/shared/services/GeolocationService.ts"));
    expect(source).toContain("fetchJsonBounded");
    expect(source).toContain("https://ipapi.co/json/");
    expect(RAW_FETCH.test(source)).toBe(false);
    expect(source).not.toContain("response.json()");
  });

  it("helper combina o sinal do chamador com o timeout e exporta o leitor limitado", () => {
    const source = read("src/shared/utils/boundedJsonFetch.ts");
    expect(source).toContain("AbortSignal.any");
    expect(source).toContain("export async function readBoundedResponseText");
    expect(source).toContain("reader.cancel()");
  });

  it("AuthService lê a resposta da função de login pelo leitor limitado, sem response.text()", () => {
    const source = codeOnly(read("src/core/auth/services/AuthService.ts"));
    expect(source).toContain("readBoundedResponseText");
    expect(source).not.toContain("response.text()");
    expect(source).not.toContain("response.json()");
  });

  it("PublicViewTrackingService não lê corpo de resposta nenhum", () => {
    const source = codeOnly(
      read("src/core/analytics/services/PublicViewTrackingService.ts"),
    );
    for (const readCall of [".json()", ".text()", ".blob()", ".arrayBuffer()"]) {
      expect(source.includes(readCall), readCall).toBe(false);
    }
  });

  it("PrivacySettingsService: o .blob() da exportação LGPD é a exceção única e declarada", () => {
    const source = codeOnly(
      read("src/core/privacy/services/PrivacySettingsService.ts"),
    );
    // Exceção consciente: exportação dos dados do próprio usuário, de
    // função própria autenticada — limitar o tamanho é decisão de
    // produto (exportação legítima pode ser grande), não teto a inventar.
    expect(source.match(/\.blob\(\)/g)).toHaveLength(1);
    expect(source).not.toContain("response.json()");
    expect(source).not.toContain("response.text()");
    expect(source).not.toContain("response.arrayBuffer()");
  });
});
