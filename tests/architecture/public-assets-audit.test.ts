import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { TERRITORY_HERO_ASSETS } from "../../src/shared/constants/territoryHeroAssets";

/**
 * Auditoria de `public/` (tudo aqui e servido verbatim na raiz):
 * manifesto de heroes == arquivos, larguras declaradas == cabecalho real,
 * sem EXIF, formato == extensao, duplicatas congeladas, precache do SW e
 * icones do manifest existentes, e teto de tamanho como ratchet.
 */
const ROOT = process.cwd();
const PUBLIC = path.join(ROOT, "public");

function listPublic(dir = PUBLIC, prefix = ""): string[] {
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .flatMap((entry) =>
      entry.isDirectory()
        ? listPublic(path.join(dir, entry.name), `${prefix}${entry.name}/`)
        : [`${prefix}${entry.name}`],
    )
    .sort();
}

function jpegWidth(data: Buffer): number {
  let i = 2;
  while (i < data.length - 9) {
    if (data[i] !== 0xff) throw new Error("jpeg segment esperado");
    const marker = data[i + 1];
    const length = data.readUInt16BE(i + 2);
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return data.readUInt16BE(i + 7);
    }
    i += 2 + length;
  }
  throw new Error("jpeg sem SOF");
}

function webpWidth(data: Buffer): number {
  const kind = data.toString("ascii", 12, 16);
  if (kind === "VP8 ") return data.readUInt16LE(26) & 0x3fff;
  if (kind === "VP8L") return (data.readUInt32LE(21) & 0x3fff) + 1;
  if (kind === "VP8X") return data.readUIntLE(24, 3) + 1;
  throw new Error(`webp desconhecido: ${kind}`);
}

describe("public assets audit", () => {
  const files = listPublic();

  it("manifesto de heroes == pares jpg/webp em public/territory/heroes", () => {
    const heroes = files.filter((f) => f.startsWith("territory/heroes/"));
    const expected = Object.keys(TERRITORY_HERO_ASSETS)
      .flatMap((slug) => [
        `territory/heroes/${slug}-768.webp`,
        `territory/heroes/${slug}.jpg`,
      ])
      .sort();
    expect(heroes).toEqual(expected);
  });

  it("larguras do manifesto == largura real no cabecalho da imagem", () => {
    for (const [slug, asset] of Object.entries(TERRITORY_HERO_ASSETS)) {
      const jpg = fs.readFileSync(path.join(PUBLIC, `territory/heroes/${slug}.jpg`));
      const webp = fs.readFileSync(path.join(PUBLIC, `territory/heroes/${slug}-768.webp`));
      expect(jpegWidth(jpg), slug).toBe(asset.jpgWidth);
      expect(webpWidth(webp), slug).toBe(asset.webpWidth);
    }
  });

  it("nenhum JPEG publico carrega EXIF", () => {
    for (const file of files.filter((f) => /\.jpe?g$/i.test(f))) {
      const data = fs.readFileSync(path.join(PUBLIC, file));
      expect(data.includes(Buffer.from("Exif\0\0")), file).toBe(false);
    }
  });

  it("formato real casa com a extensao; SVG sem script nem referencia externa", () => {
    for (const file of files) {
      const data = fs.readFileSync(path.join(PUBLIC, file));
      if (file.endsWith(".png")) expect(data.subarray(0, 8).toString("hex"), file).toBe("89504e470d0a1a0a");
      if (file.endsWith(".jpg")) expect(data.subarray(0, 3).toString("hex"), file).toBe("ffd8ff");
      if (file.endsWith(".webp")) {
        expect(data.toString("ascii", 0, 4), file).toBe("RIFF");
        expect(data.toString("ascii", 8, 12), file).toBe("WEBP");
      }
      if (file.endsWith(".svg")) {
        const svg = data.toString("utf8");
        expect(svg, file).not.toMatch(/<script|href\s*=\s*["']https?:/i);
      }
    }
  });

  it("duplicatas de conteudo congeladas nas conhecidas (barra=ondina, complexo=nordeste)", () => {
    const byHash = new Map<string, string[]>();
    for (const file of files) {
      const hash = createHash("sha256").update(fs.readFileSync(path.join(PUBLIC, file))).digest("hex");
      byHash.set(hash, [...(byHash.get(hash) ?? []), file]);
    }
    const duplicates = [...byHash.values()]
      .filter((group) => group.length > 1)
      .map((group) => group.join("="))
      .sort();
    expect(duplicates).toEqual([
      "territory/heroes/barra-768.webp=territory/heroes/ondina-768.webp",
      "territory/heroes/barra.jpg=territory/heroes/ondina.jpg",
      "territory/heroes/complexo-do-nordeste-de-amaralina-768.webp=territory/heroes/nordeste-de-amaralina-768.webp",
      "territory/heroes/complexo-do-nordeste-de-amaralina.jpg=territory/heroes/nordeste-de-amaralina.jpg",
    ]);
  });

  it("precache do SW e icones do manifest existem em public/", () => {
    const sw = fs.readFileSync(path.join(PUBLIC, "sw.js"), "utf8");
    const precache = [...sw.matchAll(/'\/([^']+)'/g)].map((m) => m[1]);
    const manifest = JSON.parse(fs.readFileSync(path.join(PUBLIC, "manifest.json"), "utf8")) as {
      icons: { src: string }[];
    };
    const referenced = [
      ...precache.filter((p) => p.includes(".")),
      ...manifest.icons.map((icon) => icon.src.replace(/^\//, "")),
    ];
    for (const ref of referenced) {
      expect(files, ref).toContain(ref);
    }
  });

  it("documentacao em public/ congelada no README de auth (sai no lote dist-artifacts)", () => {
    expect(files.filter((f) => f.endsWith(".md"))).toEqual(["auth/README.md"]);
  });

  it("tamanho total de public/ nao cresce sem revisao (ratchet)", () => {
    const total = files.reduce((sum, f) => sum + fs.statSync(path.join(PUBLIC, f)).size, 0);
    // 2.425.209 bytes apos remover o EXIF do salvador.jpg (2026-12-14).
    expect(total).toBeLessThanOrEqual(2_450_000);
    for (const file of files) {
      expect(fs.statSync(path.join(PUBLIC, file)).size, file).toBeLessThanOrEqual(260_000);
    }
  });

  it("consumidores nao montam URL de hero por template fora do manifesto", () => {
    for (const consumer of [
      "src/app/pages/TerritoryPortalPage.tsx",
      "src/modules/business/pages/CriarEmpresaPage.tsx",
    ]) {
      const src = fs.readFileSync(path.join(ROOT, consumer), "utf8");
      expect(src, consumer).toContain("getTerritoryHeroImage");
      expect(src, consumer).not.toContain("/territory/heroes/${");
    }
  });
});
