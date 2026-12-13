import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

// Onda 11: nenhuma Edge Function pode ler corpo de upstream com
// .json()/.text()/.arrayBuffer() crus — a leitura é sempre pelo helper
// limitado de _shared/url_validation.ts (teto durante o stream).
const read = (path: string) => readFileSync(path, "utf8");

describe("edge functions: leitura de upstream limitada (onda 11)", () => {
  it("mobility-pricing-rpc lê a rota OSRM com teto", () => {
    const source = read("supabase/functions/mobility-pricing-rpc/index.ts");
    expect(source).toContain("readResponseJsonWithLimit");
    expect(source).not.toContain("response.json()");
  });

  it("nominatim-proxy aplica o teto durante a leitura, não depois", () => {
    const source = read("supabase/functions/nominatim-proxy/index.ts");
    expect(source).toContain("readResponseTextWithLimit(response, 1_000_000)");
    expect(source).not.toContain("await response.text()");
    expect(source).not.toContain("rawBody.length >");
  });

  it("tryon-generate baixa imagens com teto de bytes", () => {
    const source = read("supabase/functions/tryon-generate/index.ts");
    expect(source).toContain("readResponseBytesWithLimit");
    expect(source).toContain("MAX_DOWNLOADED_IMAGE_BYTES");
    expect(source).not.toContain(".arrayBuffer()");
  });

  it("_shared expõe a leitura de bytes sobre o mesmo núcleo limitado", () => {
    const source = read("supabase/functions/_shared/url_validation.ts");
    expect(source).toContain("export async function readResponseBytesWithLimit");
    expect(source).toContain(
      "await readResponseBytesWithLimit(response, maxBytes)",
    );
  });
});
