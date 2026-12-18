import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const read = (relativePath: string) =>
  fs.readFileSync(path.join(ROOT, relativePath), "utf8");

// Sourcemap carrega sourcesContent completo: ele so pode existir entre a
// geracao e o upload ao Sentry, nunca no dist publicavel. Este guard
// trava as tres pecas: geracao "hidden" sem referencia no chunk, plugin
// que falha o build em erro de upload e gate pos-build no runner.
describe("sourcemap sentry exposure boundary", () => {
  it("generates hidden sourcemaps only for the Sentry upload", () => {
    const vite = read("vite.config.ts");

    expect(vite).toContain(
      'sourcemap: shouldGenerateSourcemaps ? "hidden" : false',
    );
    // Nunca `true`: gravaria sourceMappingURL no chunk publicado.
    expect(vite).not.toMatch(/sourcemap:\s*should\w+\s*&&/);
    expect(vite).not.toContain("sourcemap: true");
  });

  it("only runs the Sentry plugin when maps are actually generated", () => {
    const vite = read("vite.config.ts");

    expect(vite).toContain(
      "const shouldGenerateSourcemaps = shouldUploadSourcemaps && !skipSourcemap;",
    );
    expect(vite).toContain("shouldGenerateSourcemaps\n        ? sentryVitePlugin({");
  });

  it("fails the build on Sentry upload errors instead of shipping silently", () => {
    const vite = read("vite.config.ts");

    expect(vite).toContain("errorHandler: (err) => {");
    expect(vite).toContain("throw err;");
  });

  it("deletes maps across the whole dist, not only dist/assets", () => {
    const vite = read("vite.config.ts");

    expect(vite).toContain('filesToDeleteAfterUpload: ["./dist/**/*.map"]');
    expect(vite).not.toContain('"./dist/assets/**/*.map"');
  });

  it("runs the no-exposed-sourcemaps gate after the production build", () => {
    const runner = read("tools/release/run-vercel-production-build.mjs");

    const build = runner.indexOf('["npm", ["run", "build:vercel"]]');
    const gate = runner.indexOf(
      '["node", ["tools/release/validate-no-exposed-sourcemaps.mjs", "dist"]]',
    );

    expect(build).toBeGreaterThanOrEqual(0);
    expect(gate).toBeGreaterThan(build);
  });

  it("keeps public/ free of sourcemaps that would be copied to dist", () => {
    const publicDir = path.join(ROOT, "public");
    const maps: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const entryPath = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(entryPath);
        else if (entry.name.endsWith(".map")) maps.push(entryPath);
      }
    };
    walk(publicDir);

    expect(maps).toEqual([]);
  });
});

describe("validate-no-exposed-sourcemaps gate", () => {
  const runGate = (distDir: string) => {
    try {
      const stdout = execFileSync(
        process.execPath,
        [
          path.join(ROOT, "tools/release/validate-no-exposed-sourcemaps.mjs"),
          distDir,
        ],
        { encoding: "utf8" },
      );
      return { status: 0, output: stdout };
    } catch (error) {
      const failure = error as { status?: number; stdout?: string; stderr?: string };
      return {
        status: failure.status ?? 1,
        output: `${failure.stdout ?? ""}${failure.stderr ?? ""}`,
      };
    }
  };

  const makeDist = (files: Record<string, string>) => {
    const distDir = fs.mkdtempSync(path.join(os.tmpdir(), "acheg-dist-"));
    for (const [relativePath, content] of Object.entries(files)) {
      const filePath = path.join(distDir, relativePath);
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      fs.writeFileSync(filePath, content);
    }
    return distDir;
  };

  it("passes a clean dist", () => {
    const distDir = makeDist({
      "index.html": "<html></html>",
      "assets/index-abc.js": "console.log(1);",
      "assets/index-abc.css": "body{}",
    });

    expect(runGate(distDir).status).toBe(0);
  });

  it("rejects a map left in dist/assets and one copied to the dist root", () => {
    const distDir = makeDist({
      "assets/index-abc.js": "console.log(1);",
      "assets/index-abc.js.map": "{}",
      "legado.js.map": "{}",
    });

    const result = runGate(distDir);
    expect(result.status).toBe(1);
    expect(result.output).toContain("assets/index-abc.js.map");
    expect(result.output).toContain("legado.js.map");
  });

  it("rejects sourceMappingURL references, including inline data maps", () => {
    const distDir = makeDist({
      "assets/index-abc.js":
        "console.log(1);\n//# sourceMappingURL=index-abc.js.map",
      "assets/legado.css": "body{}\n/*# sourceMappingURL=data:application/json;base64,e30= */",
    });

    const result = runGate(distDir);
    expect(result.status).toBe(1);
    expect(result.output).toContain("assets/index-abc.js");
    expect(result.output).toContain("assets/legado.css");
  });

  it("rejects a missing dist instead of passing silently", () => {
    const result = runGate(path.join(os.tmpdir(), "acheg-dist-inexistente"));

    expect(result.status).toBe(1);
    expect(result.output).toContain("dist nao encontrado");
  });
});

describe("validate-no-exposed-sourcemaps content detection (onda 304B)", () => {
  const runGate = (distDir: string) => {
    try {
      const stdout = execFileSync(
        process.execPath,
        [
          path.join(ROOT, "tools/release/validate-no-exposed-sourcemaps.mjs"),
          distDir,
        ],
        { encoding: "utf8" },
      );
      return { status: 0, output: stdout };
    } catch (error) {
      const failure = error as { status?: number; stdout?: string; stderr?: string };
      return {
        status: failure.status ?? 1,
        output: `${failure.stdout ?? ""}${failure.stderr ?? ""}`,
      };
    }
  };

  const makeDist = (files: Record<string, string>) => {
    const distDir = fs.mkdtempSync(path.join(os.tmpdir(), "acheg-dist-"));
    for (const [relativePath, content] of Object.entries(files)) {
      const filePath = path.join(distDir, relativePath);
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      fs.writeFileSync(filePath, content);
    }
    return distDir;
  };

  const MAP = JSON.stringify({
    version: 3,
    file: "x.js",
    sources: ["../src/segredo.ts"],
    sourcesContent: ["const SEGREDO = 1;"],
    names: [],
    mappings: "AAAA",
  });

  it("rejects a sourcemap renamed to an allowlisted name, by content", () => {
    const distDir = makeDist({
      "index.html": "<html></html>",
      "assets/x-abc.js": MAP,
      "manifest.json": MAP,
    });

    const result = runGate(distDir);
    expect(result.status).toBe(1);
    expect(result.output).toContain("assets/x-abc.js");
    expect(result.output).toContain("manifest.json");
  });

  it("rejects sourceMappingURL outside js/css, e.g. inline in index.html", () => {
    const distDir = makeDist({
      "index.html":
        "<script>console.log(1);\n//# sourceMappingURL=data:application/json;base64,e30=</script>",
      "assets/x-abc.js": "console.log(1);",
    });

    const result = runGate(distDir);
    expect(result.status).toBe(1);
    expect(result.output).toContain("index.html");
  });

  it("rejects a map reachable only through a symlinked directory", () => {
    const distDir = makeDist({
      "index.html": "<html></html>",
      "assets/x-abc.js": "console.log(1);",
    });
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), "acheg-out-"));
    fs.writeFileSync(path.join(outside, "y.js.map"), MAP);
    fs.symlinkSync(outside, path.join(distDir, "assets/linkdir"));

    const result = runGate(distDir);
    expect(result.status).toBe(1);
    expect(result.output).toContain("assets/linkdir/y.js.map");
  });

  it("rejects an empty dist instead of calling it clean", () => {
    const distDir = fs.mkdtempSync(path.join(os.tmpdir(), "acheg-dist-"));

    const result = runGate(distDir);
    expect(result.status).toBe(1);
    expect(result.output).toContain("vazio");
  });

  it("passes ordinary js/manifest content that merely mentions version/sources", () => {
    const distDir = makeDist({
      "index.html": "<html></html>",
      "assets/x-abc.js": "const cfg = { version: 3, sources: ['a'] };",
      "manifest.json": JSON.stringify({ name: "Achegue-se", version: "3" }),
    });

    expect(runGate(distDir).status).toBe(0);
  });
});
