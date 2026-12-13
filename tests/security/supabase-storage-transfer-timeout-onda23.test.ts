import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import {
  SUPABASE_CLIENT_FETCH_TIMEOUT_MS,
  SUPABASE_STORAGE_TRANSFER_TIMEOUT_MS,
  createSupabaseApiKeySafeFetch,
} from "../../src/integrations/supabase/apiKeySafeFetch.ts";

// Onda 23: os fluxos de mídia de longa duração. Auditoria: NÃO existe
// upload chunked/resumable no app (sem tus, sem XHR, sem signed upload) —
// todo upload é uma chamada única do cliente Supabase via MediaService, e
// toda chamada do cliente passava pela fábrica com UM prazo só (120s,
// onda 21). Transferência de objeto do Storage move até 10 MB (teto dos
// buckets, onda 15): nos 120s comuns, um upload legítimo de 10 MB
// precisaria de ~700 kbps sustentados de uplink e era abortado pelo prazo
// do cliente em link mais lento — a ressalva que a onda 21 declarou. A
// correção dá prazo por fluxo na fábrica: transferência de mídia do
// Storage ganha o teto declarado de transferência; o resto segue nos
// 120s (subir a constante global enfraqueceria a proteção de todas as
// chamadas PostgREST/Auth/Functions).

const FACTORY_FILE = "src/integrations/supabase/apiKeySafeFetch.ts";
const MEDIA_SERVICE_FILE = "src/core/media/services/MediaService.ts";

const read = (path: string) => readFileSync(path, "utf8");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function listProductionFiles(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "__tests__") continue;
      files.push(...listProductionFiles(full));
    } else if (
      (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx")) &&
      !entry.name.endsWith(".spec.ts") &&
      !entry.name.endsWith(".test.ts") &&
      entry.name !== "types.generated.ts"
    ) {
      files.push(full);
    }
  }
  return files;
}

function hangingFetch(): typeof fetch {
  return ((_input: unknown, init?: RequestInit) =>
    new Promise<Response>((_resolve, reject) => {
      const signal = init?.signal;
      if (!signal) {
        reject(new Error("chamada sem signal"));
        return;
      }
      if (signal.aborted) {
        reject(signal.reason);
        return;
      }
      signal.addEventListener("abort", () => reject(signal.reason), {
        once: true,
      });
    })) as typeof fetch;
}

const publishableKey = ["sb", "publishable", "fixture"].join("_");
const REST_URL = "https://project.supabase.co/rest/v1/profiles";
const STORAGE_UPLOAD_URL =
  "https://project.supabase.co/storage/v1/object/public-assets/users/u1/foto.jpg";
const STORAGE_RENDER_URL =
  "https://project.supabase.co/storage/v1/render/image/public/public-assets/foto.jpg";
const FUNCTIONS_URL = "https://project.supabase.co/functions/v1/media-assets";

async function expectLongDeadline(url: string) {
  const safeFetch = createSupabaseApiKeySafeFetch(
    publishableKey,
    hangingFetch(),
    40,
    400,
  );
  let settled = false;
  const pending = safeFetch(url).then(
    () => {
      settled = true;
    },
    (error: unknown) => {
      settled = true;
      throw error;
    },
  );
  await sleep(150);
  expect(settled).toBe(false);
  await expect(pending).rejects.toMatchObject({ name: "TimeoutError" });
}

describe("cliente Supabase: prazo de transferência do Storage (onda 23)", () => {
  it("a constante de transferência é declarada e maior que a comum", () => {
    expect(SUPABASE_STORAGE_TRANSFER_TIMEOUT_MS).toBe(600_000);
    expect(SUPABASE_STORAGE_TRANSFER_TIMEOUT_MS).toBeGreaterThan(
      SUPABASE_CLIENT_FETCH_TIMEOUT_MS,
    );
  });

  it("chamada comum segue no prazo comum", async () => {
    const safeFetch = createSupabaseApiKeySafeFetch(
      publishableKey,
      hangingFetch(),
      40,
      400,
    );
    await expect(safeFetch(REST_URL)).rejects.toMatchObject({
      name: "TimeoutError",
    });
  });

  it("upload de objeto do Storage ganha o prazo de transferência", async () => {
    await expectLongDeadline(STORAGE_UPLOAD_URL);
  });

  it("imagem transformada (render) também é transferência", async () => {
    await expectLongDeadline(STORAGE_RENDER_URL);
  });

  it("a classificação vale para URL e Request, não só string", async () => {
    const safeFetch = createSupabaseApiKeySafeFetch(
      publishableKey,
      hangingFetch(),
      40,
      400,
    );
    let settled = 0;
    const byUrl = safeFetch(new URL(STORAGE_UPLOAD_URL)).then(
      () => settled++,
      () => settled++,
    );
    const byRequest = safeFetch(new Request(STORAGE_UPLOAD_URL)).then(
      () => settled++,
      () => settled++,
    );
    await sleep(150);
    expect(settled).toBe(0);
    await Promise.all([byUrl, byRequest]);
    expect(settled).toBe(2);
  });

  it("invoke de função (media-assets) segue no prazo comum, por desenho", async () => {
    const safeFetch = createSupabaseApiKeySafeFetch(
      publishableKey,
      hangingFetch(),
      40,
      400,
    );
    await expect(safeFetch(FUNCTIONS_URL)).rejects.toMatchObject({
      name: "TimeoutError",
    });
  });

  it("prazo de transferência inválido recusa na criação", () => {
    for (const invalid of [0, -1, Number.NaN]) {
      expect(() =>
        createSupabaseApiKeySafeFetch(
          publishableKey,
          hangingFetch(),
          120_000,
          invalid,
        ),
      ).toThrow();
    }
  });

  it("a fábrica classifica por construção, com as constantes declaradas", () => {
    const source = read(FACTORY_FILE);
    expect(source).toContain("SUPABASE_STORAGE_TRANSFER_TIMEOUT_MS");
    expect(source).toContain("/storage/v1/object/");
    expect(source).toContain("/storage/v1/render/");
    expect(source).toContain("/storage/v1/upload/resumable");
  });

  it("não existe upload chunked/resumable/XHR em src/ de produção", () => {
    const forbidden = [
      "XMLHttpRequest",
      "tus-js-client",
      "resumable",
      "uploadToSignedUrl",
      "createSignedUploadUrl",
    ];
    // Exceção declarada: a fábrica nomeia o endpoint resumable no
    // classificador de prazos (ele é o assunto desta trava) — nomear não
    // é implementar upload resumable.
    const offenders = listProductionFiles("src").filter((file) => {
      if (file === FACTORY_FILE) return false;
      const source = read(file);
      return forbidden.some((token) => source.includes(token));
    });
    expect(offenders).toEqual([]);
  });

  it("o MediaService é o único consumidor de Storage em src/ de produção", () => {
    const offenders = listProductionFiles("src").filter((file) =>
      read(file).includes("supabase.storage"),
    );
    expect(offenders).toEqual([MEDIA_SERVICE_FILE]);
  });
});
