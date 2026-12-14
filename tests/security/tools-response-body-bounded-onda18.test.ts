import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

// Onda 18: última superfície sem varredura da classe "corpo sem teto" —
// tools/ e scripts de release. A auditoria achou:
// 1. Dois tetos falsos: cleanup-merged-branches (GitHub) e
//    supabase-auth-hibp liam response.text() inteiro e só conferiam o
//    tamanho DEPOIS (mesma classe da onda 13 no Redis).
// 2. Leituras sem teto nenhum: response.json() nos scripts de release
//    (status de deploy, sondagem do release.json em loop, preflight do
//    data-plane) e nas seeds (Nominatim, IBGE, ArcGIS), e o
//    response.arrayBuffer() do teste de carga, que materializava o
//    corpo inteiro por requisição só pra drenar.
// Correção: helper único tools/_shared/bounded-response.mjs (teto
// durante o stream, Content-Length declarado recusa antes de ler,
// decode UTF-8 só no fim) fiado nos 8 pontos, e esta trava varre
// tools/ inteira pra classe não reabrir em silêncio.
const read = (path: string) => readFileSync(path, "utf8");

// O helper aceita Response real e dublês estruturais (headers.get + body
// stream/async-iterável), como os fakes abaixo.
interface BoundedResponseLike {
  headers: { get(name: string): string | null };
  body?: unknown;
}

interface BoundedResponseHelper {
  readResponseTextBounded(
    response: BoundedResponseLike,
    maxBytes: number,
  ): Promise<string>;
  readResponseJsonBounded(
    response: BoundedResponseLike,
    maxBytes: number,
  ): Promise<unknown>;
  discardResponseBodyBounded(
    response: BoundedResponseLike,
    maxBytes: number,
  ): Promise<number>;
}

const helperPromise = import(
  "../../tools/_shared/bounded-response.mjs"
) as Promise<BoundedResponseHelper>;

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

// Linhas de comentário não executam: fora da análise (padrão 13/16/17).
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

function streamResponse(
  chunks: Uint8Array[],
  headers: Record<string, string> = {},
): Response {
  let index = 0;
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (index < chunks.length) {
        controller.enqueue(chunks[index]);
        index += 1;
      } else {
        controller.close();
      }
    },
  });
  return new Response(stream, { headers });
}

describe("tools: helper de corpo limitado (onda 18)", () => {
  it("lê texto dentro do teto e JSON válido", async () => {
    const helper = await helperPromise;
    const text = await helper.readResponseTextBounded(
      streamResponse([new TextEncoder().encode('{"a":1}')]),
      1024,
    );
    expect(text).toBe('{"a":1}');
    const json = await helper.readResponseJsonBounded(
      streamResponse([new TextEncoder().encode('{"a":1}')]),
      1024,
    );
    expect(json).toEqual({ a: 1 });
  });

  it("recusa Content-Length declarado acima do teto sem tocar no corpo", async () => {
    const helper = await helperPromise;
    let readerRequested = false;
    const fakeResponse = {
      headers: {
        get: (name: string) =>
          name === "content-length" ? "2048" : null,
      },
      body: {
        getReader: () => {
          readerRequested = true;
          throw new Error("não deveria ler");
        },
      },
    };
    await expect(
      helper.readResponseTextBounded(fakeResponse, 1024),
    ).rejects.toThrow("exceeds the 1024-byte limit");
    expect(readerRequested).toBe(false);
  });

  it("recusa stream infinito com poucas leituras (teto durante o stream)", async () => {
    const helper = await helperPromise;
    let pulls = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulls += 1;
        controller.enqueue(new Uint8Array(256));
      },
    });
    await expect(
      helper.readResponseTextBounded(new Response(stream), 1024),
    ).rejects.toThrow("exceeds the 1024-byte limit");
    expect(pulls).toBeLessThanOrEqual(8);
  });

  it("corpo exatamente no teto passa; multibyte fatiado decodifica íntegro", async () => {
    const helper = await helperPromise;
    const encoded = new TextEncoder().encode("aé"); // 3 bytes, é fatiado
    const text = await helper.readResponseTextBounded(
      streamResponse([encoded.subarray(0, 2), encoded.subarray(2)]),
      3,
    );
    expect(text).toBe("aé");
  });

  it("discard conta bytes sem guardar e recusa acima do teto", async () => {
    const helper = await helperPromise;
    const total = await helper.discardResponseBodyBounded(
      streamResponse([new Uint8Array(10), new Uint8Array(5)]),
      100,
    );
    expect(total).toBe(15);
    await expect(
      helper.discardResponseBodyBounded(
        streamResponse([new Uint8Array(50), new Uint8Array(60)]),
        100,
      ),
    ).rejects.toThrow("exceeds the 100-byte limit");
  });

  it("aceita stream Node async-iterável (node-fetch v3 das seeds)", async () => {
    const helper = await helperPromise;
    async function* gen() {
      yield new TextEncoder().encode('{"ok":');
      yield new TextEncoder().encode("true}");
    }
    const fakeResponse = {
      headers: { get: () => null },
      body: gen(),
    };
    const json = await helper.readResponseJsonBounded(fakeResponse, 1024);
    expect(json).toEqual({ ok: true });
  });
});

describe("tools: varredura de corpo sem teto (onda 18)", () => {
  const sources = toolsSources().filter(
    ({ path }) => !path.endsWith("tools/_shared/bounded-response.mjs"),
  );

  it("nenhum script de tools/ lê corpo de resposta com text()/json()/arrayBuffer()/blob() cru", () => {
    const patterns = [
      "response.text()",
      "response.json()",
      "response.arrayBuffer()",
      "response.blob()",
      "anonymousResponse.text()",
      "anonymousResponse.json()",
    ];
    const offenders = sources
      .filter(({ source }) =>
        patterns.some((pattern) => codeOnly(source).includes(pattern)),
      )
      .map(({ path }) => path);
    expect(offenders).toEqual([]);
  });

  it("os 8 pontos migrados usam o helper limitado", () => {
    const expectations: Record<string, string> = {
      "tools/github/cleanup-merged-branches.mjs": "readResponseTextBounded",
      "tools/security/supabase-auth-hibp.mjs": "readResponseTextBounded",
      "tools/release/check-production-deployment-status.mjs":
        "readResponseJsonBounded",
      "tools/release/wait-for-production-release.mjs":
        "readResponseJsonBounded",
      "tools/release/preflight-production-territorial-data-plane.ts":
        "readResponseJsonBounded",
      "tools/release/community-staging-load-test.mjs":
        "discardResponseBodyBounded",
      "tools/seeds/geocode-locations.ts": "readResponseJsonBounded",
      "tools/seeds/sync-national-districts-ibge.ts":
        "readResponseJsonBounded",
      "tools/seeds/sync-municipal-neighborhoods.ts":
        "readResponseJsonBounded",
    };
    for (const [path, symbol] of Object.entries(expectations)) {
      expect(read(path), path).toContain(symbol);
      expect(read(path), path).toContain("bounded-response.mjs");
    }
    // IBGE usa o helper nas duas leituras (distritos + geocodificação).
    const ibge = read("tools/seeds/sync-national-districts-ibge.ts");
    expect(ibge.split("readResponseJsonBounded(").length - 1).toBe(2);
  });

  it(".arrayBuffer() restante é só exceção declarada (storage próprio/blob local)", () => {
    // backup-storage: download do próprio bucket de backup, gravado em
    // disco em seguida (o objeto já nasce sob o teto do bucket, onda 15).
    // backfill de mídia: Blob local da transformação de imagem e
    // download do próprio storage; o fetch de origem dele já é limitado
    // por stream com MAX_SOURCE_BYTES (travado abaixo).
    const counts: Record<string, number> = {};
    for (const { path, source } of sources) {
      const found = codeOnly(source).split(".arrayBuffer()").length - 1;
      if (found > 0) counts[relative("tools", path)] = found;
    }
    expect(counts).toEqual({
      "maintenance/backup-storage.ts": 1,
      "migrations/media-assets-cp016-backfill.ts": 2,
    });
    const backfill = read("tools/migrations/media-assets-cp016-backfill.ts");
    expect(backfill).toContain("response.body.getReader()");
    expect(backfill).toContain("MAX_SOURCE_BYTES");
  });

  it("HEAD sem corpo e probe que só lê status seguem sem leitura de corpo", () => {
    const validateSetup = codeOnly(read("tools/release/validate-e2e-setup.ts"));
    expect(validateSetup).toContain('method: "HEAD"');
    const probe = codeOnly(
      read("tools/security/classified-messaging-inbox-authz-probe.mjs"),
    );
    expect(probe).toContain("anonymousResponse.status");
    expect(probe).not.toContain(".text()");
    expect(probe).not.toContain(".json()");
  });

  it("o único Invoke-WebRequest é readiness em loopback (127.0.0.1)", () => {
    const withInvoke = sources.filter(({ source }) =>
      codeOnly(source).includes("Invoke-WebRequest"),
    );
    expect(withInvoke.map(({ path }) => relative("tools", path))).toEqual([
      "release/run-preview-e2e.ps1",
    ]);
    expect(withInvoke[0].source).toContain("http://127.0.0.1:$Port/");
    expect(
      codeOnly(withInvoke[0].source).split("Invoke-WebRequest").length - 1,
    ).toBe(1);
  });

  it("helper existe com teto durante o stream e decode no fim", () => {
    const helper = read("tools/_shared/bounded-response.mjs");
    expect(helper).toContain("getReader()");
    expect(helper).toContain("reader.cancel()");
    expect(helper).toContain("content-length");
    expect(helper).toContain("new TextDecoder().decode(merged)");
    expect(helper).toContain("Symbol.asyncIterator");
  });
});
