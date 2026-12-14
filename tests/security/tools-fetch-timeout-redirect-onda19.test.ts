import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

// Onda 19: a classe vizinha da onda 18 em tools/ — fetch sem timeout
// e sem redirect recusado. A auditoria achou:
// 1. Sem timeout nenhum: as 3 seeds (Nominatim ×2, IBGE, ArcGIS), o
//    status de deploy do GitHub, o teste de carga, a sonda de
//    classificados e o HEAD do validate-e2e-setup. Um servidor que
//    aceita a conexão e nunca responde pendurava a ferramenta — a
//    sondagem de release tinha prazo total de 10 min, mas um fetch
//    travado nunca devolvia o controle pro laço conferir o prazo.
// 2. Sem redirect recusado: seeds, teste de carga, sonda e o preflight
//    (que já tinha timeout) — o fetch segue 3xx por padrão e várias
//    dessas chamadas mandam credencial no header (apikey/Bearer).
// Correção: política única tools/_shared/bounded-fetch.mjs
// (boundedFetchInit: redirect "error" não sobrescrevível + signal de
// timeout, combinado com o signal do chamador) fiada nos pontos que
// faltavam; os pontos que já declaravam os dois inline (cleanup do
// GitHub, HIBP, backfill de mídia, preflight) seguem como estão e a
// trava aceita os dois desenhos — mas exige um deles em TODO arquivo
// de tools/ que chama fetch.
const read = (path: string) => readFileSync(path, "utf8");

interface BoundedFetchHelper {
  boundedFetchInit(
    init: RequestInit,
    timeoutMs: number,
  ): RequestInit & { redirect: "error"; signal: AbortSignal };
}

const helperPromise = import(
  "../../tools/_shared/bounded-fetch.mjs"
) as Promise<BoundedFetchHelper>;

function toolsSources(): { path: string; source: string }[] {
  const root = "tools";
  const out: { path: string; source: string }[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry);
      if (statSync(full).isDirectory()) {
        walk(full);
      } else if (
        entry.endsWith(".mjs") ||
        entry.endsWith(".ts") ||
        entry.endsWith(".ps1") ||
        entry.endsWith(".sh")
      ) {
        out.push({ path: full, source: read(full) });
      }
    }
  };
  walk(root);
  return out;
}

// Linhas de comentário não executam: fora da análise (padrão 13/16/17/18).
function codeOnly(source: string): string {
  return source
    .split("\n")
    .filter((line) => {
      const trimmed = line.trim();
      return (
        !trimmed.startsWith("*") &&
        !trimmed.startsWith("/*") &&
        !trimmed.startsWith("//") &&
        !trimmed.startsWith("#")
      );
    })
    .join("\n");
}

const FETCH_CALL = /\bfetch\s*\(|\bfetchImpl\s*\(/;

function fetchFiles(): { path: string; source: string }[] {
  return toolsSources().filter(
    ({ path, source }) =>
      !path.endsWith("tools/_shared/bounded-fetch.mjs") &&
      FETCH_CALL.test(codeOnly(source)),
  );
}

describe("tools: helper de política de fetch (onda 19)", () => {
  it("devolve redirect recusado e signal de timeout, preservando o init", async () => {
    const helper = await helperPromise;
    const init = helper.boundedFetchInit(
      { method: "POST", headers: { "x-a": "1" } },
      30_000,
    );
    expect(init.method).toBe("POST");
    expect(init.headers).toEqual({ "x-a": "1" });
    expect(init.redirect).toBe("error");
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(init.signal.aborted).toBe(false);
  });

  it("o chamador não sobrescreve o redirect recusado", async () => {
    const helper = await helperPromise;
    const init = helper.boundedFetchInit({ redirect: "follow" }, 30_000);
    expect(init.redirect).toBe("error");
  });

  it("timeout inválido é recusado", async () => {
    const helper = await helperPromise;
    for (const bad of [0, -1, 1.5, Number.NaN]) {
      expect(() => helper.boundedFetchInit({}, bad)).toThrow(
        "timeoutMs must be a positive integer",
      );
    }
  });

  it("o signal de timeout aborta sozinho no prazo", async () => {
    const helper = await helperPromise;
    const init = helper.boundedFetchInit({}, 20);
    expect(init.signal.aborted).toBe(false);
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(init.signal.aborted).toBe(true);
  });

  it("combina o signal do chamador com o timeout (o primeiro vence)", async () => {
    const helper = await helperPromise;
    const controller = new AbortController();
    const init = helper.boundedFetchInit(
      { signal: controller.signal },
      30_000,
    );
    expect(init.signal.aborted).toBe(false);
    controller.abort();
    expect(init.signal.aborted).toBe(true);
  });
});

describe("tools: varredura de timeout/redirect em fetch (onda 19)", () => {
  it("o conjunto de arquivos que chamam fetch é exatamente o auditado", () => {
    const found = fetchFiles()
      .map(({ path }) => relative("tools", path))
      .sort();
    expect(found).toEqual(
      [
        "github/cleanup-merged-branches.mjs",
        "migrations/media-assets-cp016-backfill.ts",
        "release/check-production-deployment-status.mjs",
        "release/community-staging-load-test.mjs",
        "release/preflight-production-territorial-data-plane.ts",
        "release/validate-e2e-setup.ts",
        "release/wait-for-production-release.mjs",
        "seeds/geocode-locations.ts",
        "seeds/sync-municipal-neighborhoods.ts",
        "seeds/sync-national-districts-ibge.ts",
        "security/classified-messaging-inbox-authz-probe.mjs",
        "security/supabase-auth-hibp.mjs",
      ].sort(),
    );
  });

  it("todo fetch de tools/ tem timeout e redirect recusado (helper ou inline provado)", () => {
    // Exceção única e declarada: validate-e2e-setup faz HEAD no dev
    // server LOCAL, sem nenhuma credencial no header — o timeout é
    // exigido, o redirect segue o padrão do node-fetch.
    const redirectWaived = new Set(["release/validate-e2e-setup.ts"]);
    const offenders: string[] = [];
    for (const { path, source } of fetchFiles()) {
      const code = codeOnly(source);
      const rel = relative("tools", path);
      const hasTimeout =
        code.includes("boundedFetchInit(") ||
        code.includes("AbortSignal.timeout(") ||
        code.includes("AbortController");
      const hasRedirectRefused =
        code.includes("boundedFetchInit(") ||
        code.includes('redirect: "error"') ||
        code.includes("redirect: 'error'");
      if (!hasTimeout) offenders.push(`${rel}: sem timeout`);
      if (!hasRedirectRefused && !redirectWaived.has(rel)) {
        offenders.push(`${rel}: sem redirect recusado`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("os pontos corrigidos na onda 19 usam a política única", () => {
    const expectations: Record<string, number> = {
      "tools/release/check-production-deployment-status.mjs": 1,
      "tools/release/wait-for-production-release.mjs": 1,
      "tools/release/community-staging-load-test.mjs": 1,
      "tools/security/classified-messaging-inbox-authz-probe.mjs": 1,
      "tools/seeds/geocode-locations.ts": 1,
      // IBGE: distritos (120s) + geocodificação Nominatim (30s).
      "tools/seeds/sync-national-districts-ibge.ts": 2,
      "tools/seeds/sync-municipal-neighborhoods.ts": 1,
    };
    for (const [path, calls] of Object.entries(expectations)) {
      const code = codeOnly(read(path));
      expect(code, path).toContain("bounded-fetch.mjs");
      expect(code.split("boundedFetchInit(").length - 1, path).toBe(calls);
    }
  });

  it("preflight ganhou redirect recusado sem perder o timeout parametrizado", () => {
    const code = codeOnly(
      read("tools/release/preflight-production-territorial-data-plane.ts"),
    );
    expect(code).toContain('redirect: "error"');
    expect(code).toContain("AbortSignal.timeout(timeoutMs)");
  });

  it("nenhum arquivo de tools/ declara redirect follow/manual em código", () => {
    const offenders = toolsSources()
      .filter(({ source }) => {
        const code = codeOnly(source);
        return (
          code.includes('redirect: "follow"') ||
          code.includes("redirect: 'follow'") ||
          code.includes('redirect: "manual"') ||
          code.includes("redirect: 'manual'")
        );
      })
      .map(({ path }) => path);
    expect(offenders).toEqual([]);
  });

  it("o readiness em PowerShell segue com TimeoutSec declarado", () => {
    const ps1 = codeOnly(read("tools/release/run-preview-e2e.ps1"));
    expect(ps1).toContain("Invoke-WebRequest");
    expect(ps1).toContain("-TimeoutSec 5");
  });

  it("helper existe com redirect não sobrescrevível e combinação de sinais", () => {
    const helper = read("tools/_shared/bounded-fetch.mjs");
    expect(helper).toContain('redirect: "error"');
    expect(helper).toContain("AbortSignal.timeout(timeoutMs)");
    expect(helper).toContain("AbortSignal.any(");
  });
});
