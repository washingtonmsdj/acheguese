import { execFileSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const VALIDATOR = join(
  process.cwd(),
  "tools/release/validate-bundle-budget.mjs",
);

// Espelha BUNDLE_BUDGETS.vendors: ausencia de vendor reprova, entao a
// fixture precisa de todos os vendors do budget.
const VENDORS = [
  "vendor-maplibre",
  "vendor-sentry",
  "vendor-sentry-replay",
  "vendor-charts",
  "vendor-react",
  "vendor-router",
  "vendor-supabase",
  "vendor-motion",
  "vendor-motion-config",
  "vendor-query",
  "vendor-validation",
  "vendor-date",
  "vendor-lodash",
  "vendor-ui-utils",
];

function makeDist(
  files: Record<string, number>,
  indexHtml: string,
  nonAssetFiles: Record<string, number> = {},
): string {
  const dist = mkdtempSync(join(tmpdir(), "acheguese-bundle-budget-"));
  for (const [name, kib] of Object.entries(files)) {
    const filePath = join(dist, "assets", name);
    mkdirSync(join(filePath, ".."), { recursive: true });
    // Conteudo incompressivel o bastante para o gzip acompanhar o raw.
    writeFileSync(filePath, Buffer.alloc(kib * 1024, 0x61));
  }
  // Copia de public/ + gerados fora de assets/: caminho relativo ao dist.
  for (const [name, kib] of Object.entries(nonAssetFiles)) {
    const filePath = join(dist, name);
    mkdirSync(join(filePath, ".."), { recursive: true });
    writeFileSync(filePath, Buffer.alloc(kib * 1024, 0x61));
  }
  writeFileSync(join(dist, "index.html"), indexHtml);
  return dist;
}

function runValidator(dist: string): { status: number; output: string } {
  try {
    const output = execFileSync("node", [VALIDATOR, dist], {
      encoding: "utf8",
    });
    return { status: 0, output };
  } catch (error) {
    const failed = error as { status?: number; stdout?: string; stderr?: string };
    return {
      status: failed.status ?? 1,
      output: `${failed.stdout ?? ""}${failed.stderr ?? ""}`,
    };
  }
}

const vendorFiles = Object.fromEntries(
  VENDORS.map((vendor) => [`${vendor}-abc123.mjs`, 4]),
);

describe("bundle budget validator (.mjs e assets)", () => {
  it("aceita build com vendors e entry .mjs dentro dos tetos", () => {
    const dist = makeDist(
      { ...vendorFiles, "index-abc123.mjs": 4, "index-abc123.css": 4 },
      '<script type="module" src="/assets/index-abc123.mjs"></script>' +
        '<link rel="stylesheet" href="/assets/index-abc123.css">',
    );
    try {
      const result = runValidator(dist);
      expect(result.output).toContain("[bundle-budget] ok");
      expect(result.status).toBe(0);
    } finally {
      rmSync(dist, { recursive: true, force: true });
    }
  });

  it("reprova .mjs gigante no initial, em subpasta e asset nao-JS gigante", () => {
    const dist = makeDist(
      {
        ...vendorFiles,
        "index-abc123.mjs": 900,
        "nested/worker-abc123.mjs": 1200,
        "hero-abc123.jpg": 1200,
        "vendor-sentry-abc123.js.map": 4,
      },
      '<script type="module" src="/assets/index-abc123.mjs"></script>',
    );
    try {
      const result = runValidator(dist);
      expect(result.status).toBe(1);
      expect(result.output).toContain("initial raw");
      expect(result.output).toContain("acima do teto");
      expect(result.output).toContain("chunk nested/worker-abc123.mjs");
      expect(result.output).toContain("asset hero-abc123.jpg");
      expect(result.output).toContain(
        "sourcemap em dist/assets: vendor-sentry-abc123.js.map",
      );
    } finally {
      rmSync(dist, { recursive: true, force: true });
    }
  });

  it("reprova chunk comum que arrasta o motor do mapa; import dinamico pode", () => {
    const dist = makeDist(
      { ...vendorFiles, "index-abc123.mjs": 4 },
      '<script type="module" src="/assets/index-abc123.mjs"></script>',
    );
    const write = (name: string, code: string) =>
      writeFileSync(join(dist, "assets", name), code);
    try {
      write("loadMapLibreRuntime-a1.js", 'import("./vendor-maplibre-abc123.mjs")');
      write("MapLibreAdapterRuntime-a1.js", 'import{A}from"./vendor-maplibre-abc123.mjs"');
      expect(runValidator(dist).status).toBe(0);

      write("supabase-a1.js", 'import"./vendor-maplibre-abc123.mjs";export{}');
      const result = runValidator(dist);
      expect(result.status).toBe(1);
      expect(result.output).toContain("chunk supabase-a1.js arrasta o motor do mapa");
    } finally {
      rmSync(dist, { recursive: true, force: true });
    }
  });

  it("sem index.html reprova com mensagem, sem excecao", () => {
    const dist = makeDist({ ...vendorFiles }, "");
    rmSync(join(dist, "index.html"));
    try {
      const result = runValidator(dist);
      expect(result.status).toBe(1);
      expect(result.output).toContain(
        "nenhum asset inicial referenciado no dist/index.html",
      );
    } finally {
      rmSync(dist, { recursive: true, force: true });
    }
  });
  it("reprova nao-assets acima do total mesmo com assets dentro dos tetos", () => {
    const heroes = Object.fromEntries(
      Array.from({ length: 10 }, (_, i) => [`territory/heroes/h${i}.jpg`, 300]),
    );
    const dist = makeDist(
      { ...vendorFiles, "index-abc123.mjs": 4 },
      '<script type="module" src="/assets/index-abc123.mjs"></script>',
      heroes,
    );
    try {
      const result = runValidator(dist);
      expect(result.status).toBe(1);
      expect(result.output).toContain("total nao-assets");
      expect(result.output).toContain("acima do teto 2900 KiB");
    } finally {
      rmSync(dist, { recursive: true, force: true });
    }
  });

  it("reprova arquivo unico de public/ acima de 300 KiB nomeando o caminho", () => {
    const dist = makeDist(
      { ...vendorFiles, "index-abc123.mjs": 4 },
      '<script type="module" src="/assets/index-abc123.mjs"></script>',
      { "territory/heroes/gigante.jpg": 301 },
    );
    try {
      const result = runValidator(dist);
      expect(result.status).toBe(1);
      expect(result.output).toContain(
        "arquivo nao-asset territory/heroes/gigante.jpg",
      );
    } finally {
      rmSync(dist, { recursive: true, force: true });
    }
  });

  it("reprova JS de raiz (fora do bundler) acima do teto proprio", () => {
    const dist = makeDist(
      { ...vendorFiles, "index-abc123.mjs": 4 },
      '<script type="module" src="/assets/index-abc123.mjs"></script>',
      { "sw.js": 27 },
    );
    try {
      const result = runValidator(dist);
      expect(result.status).toBe(1);
      expect(result.output).toContain("JS nao-asset raw");
    } finally {
      rmSync(dist, { recursive: true, force: true });
    }
  });

  it("aceita public/ dentro dos tetos e conta JS de raiz no initial", () => {
    const dist = makeDist(
      { ...vendorFiles, "index-abc123.mjs": 4, "index-abc123.css": 4 },
      '<script src="/theme-init.js"></script>' +
        '<script type="module" src="/assets/index-abc123.mjs"></script>' +
        '<link rel="stylesheet" href="/assets/index-abc123.css">',
      { "theme-init.js": 2, "sw.js": 10, "territory/heroes/salvador.jpg": 249 },
    );
    try {
      const result = runValidator(dist);
      expect(result.output).toContain("[bundle-budget] ok");
      expect(result.output).toContain("total dist raw");
      expect(result.status).toBe(0);
    } finally {
      rmSync(dist, { recursive: true, force: true });
    }
  });

  it("reprova asset inicial referenciado mas ausente no dist", () => {
    const dist = makeDist(
      { ...vendorFiles, "index-abc123.mjs": 4 },
      '<script type="module" src="/assets/index-abc123.mjs"></script>' +
        '<link rel="modulepreload" href="/assets/sumiu-xyz.mjs">',
    );
    try {
      const result = runValidator(dist);
      expect(result.status).toBe(1);
      expect(result.output).toContain(
        "asset inicial referenciado ausente no dist: assets/sumiu-xyz.mjs",
      );
    } finally {
      rmSync(dist, { recursive: true, force: true });
    }
  });

  it("symlink quebrado no dist reprova nomeado, sem stack trace", () => {
    const dist = makeDist(
      { ...vendorFiles, "index-abc123.mjs": 4 },
      '<script type="module" src="/assets/index-abc123.mjs"></script>',
    );
    symlinkSync(join(dist, "nao-existe.jpg"), join(dist, "quebrado.jpg"));
    try {
      const result = runValidator(dist);
      expect(result.status).toBe(1);
      expect(result.output).toContain("arquivo nao legivel no dist: quebrado.jpg");
      expect(result.output).not.toContain("node:internal");
    } finally {
      rmSync(dist, { recursive: true, force: true });
    }
  });
});
