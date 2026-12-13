import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import {
  ALLOWED_REDIRECT_FETCH_TIMEOUT_MS,
  fetchFollowingAllowedRedirects,
} from "../../supabase/functions/_ai/requestGuards.ts";

// Onda 20: toda chamada upstream de Edge Function tem prazo declarado e
// redirect recusado ou revalidado. A onda 11 limitou o CORPO das respostas;
// esta fecha o PRAZO das chamadas fora do _shared — o buraco real era o
// fetchFollowingAllowedRedirects (downloads de imagem do tryon), que
// revalidava cada salto mas não tinha prazo nenhum por salto.

const FUNCTIONS_ROOT = "supabase/functions";

function listProductionTsFiles(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "__tests__") continue;
      files.push(...listProductionTsFiles(full));
    } else if (
      entry.name.endsWith(".ts") &&
      !entry.name.endsWith(".spec.ts") &&
      !entry.name.endsWith(".test.ts")
    ) {
      files.push(full);
    }
  }
  return files;
}

const productionFiles = listProductionTsFiles(FUNCTIONS_ROOT);
const read = (path: string) => readFileSync(path, "utf8");

const isAllowed = (candidate: string) => candidate.startsWith("https://cdn.example.com/");

describe("edge functions: prazo do fetch com redirect revalidado (onda 20)", () => {
  it("cada salto recebe signal com prazo e redirect manual", async () => {
    const signals: AbortSignal[] = [];
    const seenInit: RequestInit[] = [];
    const fetchFn = (async (_input: string, init?: RequestInit) => {
      seenInit.push(init ?? {});
      signals.push(init?.signal as AbortSignal);
      return new Response("img", { status: 200 });
    }) as typeof fetch;

    const response = await fetchFollowingAllowedRedirects(
      "https://cdn.example.com/a.png",
      isAllowed,
      {},
      fetchFn,
    );

    expect(response.status).toBe(200);
    expect(seenInit).toHaveLength(1);
    expect(seenInit[0].redirect).toBe("manual");
    expect(signals[0]).toBeInstanceOf(AbortSignal);
    expect(signals[0].aborted).toBe(false);
    expect(ALLOWED_REDIRECT_FETCH_TIMEOUT_MS).toBe(30_000);
  });

  it("upstream que nunca responde estoura o prazo declarado", async () => {
    const hangingFetch = ((_input: string, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () =>
          reject(new Error("abortado pelo prazo")),
        );
      })) as typeof fetch;

    await expect(
      fetchFollowingAllowedRedirects(
        "https://cdn.example.com/lenta.png",
        isAllowed,
        {},
        hangingFetch,
        3,
        { timeoutMs: 25 },
      ),
    ).rejects.toThrow(/abortado pelo prazo/);
  });

  it("prazo inválido recusa antes de qualquer fetch", async () => {
    let calls = 0;
    const fetchFn = (async () => {
      calls++;
      return new Response("img", { status: 200 });
    }) as typeof fetch;

    for (const timeoutMs of [0, -1, Number.NaN]) {
      await expect(
        fetchFollowingAllowedRedirects(
          "https://cdn.example.com/a.png",
          isAllowed,
          {},
          fetchFn,
          3,
          { timeoutMs },
        ),
      ).rejects.toThrow(/timeoutMs/);
    }
    expect(calls).toBe(0);
  });

  it("o signal do chamador continua valendo, combinado com o prazo", async () => {
    const caller = new AbortController();
    let seenSignal: AbortSignal | undefined;
    const fetchFn = ((_input: string, init?: RequestInit) => {
      seenSignal = init?.signal as AbortSignal;
      return new Promise<Response>((_resolve, reject) => {
        seenSignal?.addEventListener("abort", () => reject(new Error("abortado")));
      });
    }) as typeof fetch;

    const pending = fetchFollowingAllowedRedirects(
      "https://cdn.example.com/a.png",
      isAllowed,
      { signal: caller.signal },
      fetchFn,
      3,
      { timeoutMs: 60_000 },
    );
    caller.abort();
    await expect(pending).rejects.toThrow(/abortado/);
    expect(seenSignal).not.toBe(caller.signal);
  });

  it("cada salto de redirect ganha um prazo novo", async () => {
    const signals: AbortSignal[] = [];
    let calls = 0;
    const fetchFn = (async (_input: string, init?: RequestInit) => {
      calls++;
      signals.push(init?.signal as AbortSignal);
      return calls === 1
        ? new Response(null, {
            status: 302,
            headers: { location: "https://cdn.example.com/b.png" },
          })
        : new Response("img", { status: 200 });
    }) as typeof fetch;

    const response = await fetchFollowingAllowedRedirects(
      "https://cdn.example.com/a.png",
      isAllowed,
      {},
      fetchFn,
    );
    expect(response.status).toBe(200);
    expect(signals).toHaveLength(2);
    expect(signals[0]).not.toBe(signals[1]);
  });
});

describe("edge functions: varredura de prazo/redirect (onda 20)", () => {
  it("todo chamador de fetchWithoutRedirect declara um prazo no mesmo arquivo", () => {
    const deadlinePattern = /timeoutMs|AbortSignal\.timeout|AbortController/;
    const offenders = productionFiles.filter((file) => {
      const source = read(file);
      return source.includes("fetchWithoutRedirect(") && !deadlinePattern.test(source);
    });
    expect(offenders).toEqual([]);
  });

  it("fetchFollowingAllowedRedirects tem prazo por construção e o tryon o consome", () => {
    const guards = read("supabase/functions/_ai/requestGuards.ts");
    expect(guards).toContain("ALLOWED_REDIRECT_FETCH_TIMEOUT_MS = 30_000");
    expect(guards).toContain("AbortSignal.timeout(timeoutMs)");

    const tryon = read("supabase/functions/tryon-generate/index.ts");
    const calls = tryon.match(/fetchFollowingAllowedRedirects\(/g) ?? [];
    expect(calls).toHaveLength(2);
  });

  it("nenhum fetch de produção segue redirect por conta própria", () => {
    const offenders = productionFiles.filter((file) =>
      /redirect:\s*["']follow["']/.test(read(file)),
    );
    expect(offenders).toEqual([]);
  });

  it("fetch global cru só existe como definição de handler ou exemplo em comentário", () => {
    const bareFetchPattern = /(^|[^.\w$])fetch\s*\(/;
    const offenders: string[] = [];
    for (const file of productionFiles) {
      for (const line of read(file).split("\n")) {
        if (!bareFetchPattern.test(line)) continue;
        // Definição do handler Deno.serve e o exemplo em JSDoc do cache
        // não são chamadas upstream.
        if (/async fetch\(/.test(line) || line.includes("api.example.com")) continue;
        offenders.push(`${file}: ${line.trim()}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("as três functions de billing declaram o prazo do Stripe no construtor", () => {
    for (const file of [
      "supabase/functions/billing-create-checkout/index.ts",
      "supabase/functions/billing-create-portal/index.ts",
      "supabase/functions/billing-webhook/index.ts",
    ]) {
      const source = read(file);
      expect(source).toContain("new Stripe(");
      expect(source).toContain("timeout: 80_000");
    }
  });
});
