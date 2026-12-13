import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

// Onda 13: superfície Node/Vercel (api/). A auditoria achou:
// 1. Nenhuma rota handler versionada — api/ só tem _shared/ (a Vercel
//    serve arquivos de api/ como rotas; handler novo nasce visível aqui).
// 2. O único corpo lido no runtime Node era a resposta do Redis em
//    securityStore.ts, com teto checado DEPOIS de response.text() ler
//    tudo — a mesma classe das ondas 11/12. Agora o teto vale durante o
//    stream. Estas travas impedem regressão dos dois pontos.
const read = (path: string) => readFileSync(path, "utf8");

function apiSources(): { path: string; source: string }[] {
  const root = "api";
  const out: { path: string; source: string }[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry);
      if (statSync(full).isDirectory()) {
        walk(full);
      } else if (entry.endsWith(".ts")) {
        out.push({ path: full, source: read(full) });
      }
    }
  };
  walk(root);
  return out;
}

describe("api node/vercel: corpos limitados (onda 13)", () => {
  it("api/ não tem rota handler: todo arquivo vive em _shared/", () => {
    const outside = apiSources()
      .map(({ path }) => relative("api", path))
      .filter((path) => !path.startsWith("_shared/"));
    expect(outside).toEqual([]);
  });

  it("securityStore lê a resposta do Redis por stream com teto, sem response.text()/json()", () => {
    const source = read("api/_shared/securityStore.ts");
    expect(source).toContain("response.body.getReader()");
    expect(source).toContain("reader.cancel()");
    expect(source).toContain("readResponseTextBounded(response, REDIS_MAX_RESPONSE_BYTES)");
    expect(source).not.toContain("response.text()");
    expect(source).not.toContain("response.json()");
  });

  it("nenhum arquivo de api/ lê corpo de requisição direto", () => {
    const patterns = [
      "req.body",
      "request.body",
      ".on('data'",
      '.on("data"',
      "request.json()",
      "req.json(",
      "req.text(",
      "bodyParser",
    ];
    const offenders = apiSources()
      .filter(({ source }) => patterns.some((pattern) => source.includes(pattern)))
      .map(({ path }) => path);
    expect(offenders).toEqual([]);
  });
});
