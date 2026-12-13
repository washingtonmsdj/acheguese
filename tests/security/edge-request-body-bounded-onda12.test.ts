import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

// Onda 12: corpo de REQUISIÇÃO do cliente nas Edge Functions só entra
// pelo readJsonBody/readTextBody de _shared/security.ts, e a leitura lá
// aplica o teto DURANTE o stream — nunca req.text() inteiro pra memória
// com checagem depois (o buraco era corpo chunked sem Content-Length).
const read = (path: string) => readFileSync(path, "utf8");

function functionSources(): { path: string; source: string }[] {
  const root = "supabase/functions";
  const out: { path: string; source: string }[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry);
      if (statSync(full).isDirectory()) {
        if (entry !== "_shared" && entry !== "__tests__") walk(full);
      } else if (entry.endsWith(".ts")) {
        out.push({ path: full, source: read(full) });
      }
    }
  };
  walk(root);
  return out;
}

describe("edge functions: corpo de requisição limitado (onda 12)", () => {
  it("_shared/security.ts lê o corpo por stream com teto, sem req.text()", () => {
    const source = read("supabase/functions/_shared/security.ts");
    expect(source).toContain("req.body.getReader()");
    expect(source).toContain("reader.cancel()");
    expect(source).not.toContain("await req.text()");
    // readJsonBody e readTextBody delegam pro mesmo núcleo limitado
    expect(source).toContain("return readBodyText(req, options)");
  });

  it("nenhuma function lê corpo da requisição direto (req.json/text/arrayBuffer/blob)", () => {
    const offenders = functionSources()
      .filter(({ source }) =>
        /req\.(json|text|arrayBuffer|blob)\s*\(/.test(source) ||
        /request\.(json|text|arrayBuffer|blob)\s*\(/.test(source)
      )
      .map(({ path }) => path);
    expect(offenders).toEqual([]);
  });

  it("formData só existe no media-assets, atrás do portão de Content-Length", () => {
    const withFormData = functionSources()
      .filter(({ source }) => /\.formData\s*\(/.test(source))
      .map(({ path }) => path);
    expect(withFormData).toEqual(["supabase/functions/media-assets/index.ts"]);

    const media = read("supabase/functions/media-assets/index.ts");
    // Sem Content-Length declarado não há parse: 411 antes do formData,
    // e o teto declarado (arquivo + overhead) é recusado com 413.
    expect(media).toContain('"Content-Length is required"');
    expect(media).toContain(
      "contentLength > MAX_MEDIA_ASSET_BYTES + MAX_MULTIPART_OVERHEAD_BYTES",
    );
    expect(media.indexOf('"Content-Length is required"')).toBeLessThan(
      media.indexOf("req.formData()"),
    );
  });
});
