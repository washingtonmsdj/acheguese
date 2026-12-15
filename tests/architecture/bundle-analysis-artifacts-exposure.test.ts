import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const read = (relativePath: string) =>
  fs.readFileSync(path.join(ROOT, relativePath), "utf8");

// Stats/manifest/relatorio de analise carregam o grafo de modulos: sao
// artefatos internos (.bundle-analysis/), nunca do dist publicavel, onde
// /stats.html seria servido pela Vercel. Este guard trava as tres pecas:
// isolamento no vite.config, recusa na Vercel e gate pos-build no runner.
describe("bundle analysis artifacts exposure boundary", () => {
  it("writes analysis artifacts outside the publishable dist", () => {
    const vite = read("vite.config.ts");

    expect(vite).toContain('filename: "./.bundle-analysis/stats.html"');
    expect(vite).not.toContain('"./dist/stats.html"');
    expect(vite).toContain(
      'outDir: shouldAnalyzeBundle ? ".bundle-analysis/dist" : "dist"',
    );
  });

  it("refuses bundle analysis in a Vercel build", () => {
    const vite = read("vite.config.ts");

    expect(vite).toContain("shouldAnalyzeBundle && process.env.VERCEL");
    expect(vite).toContain("nao pode rodar em build da Vercel");
  });

  it("keeps the analysis directory out of git", () => {
    expect(read(".gitignore")).toContain(".bundle-analysis/");
  });

  it("runs the no-analysis-artifacts gate after the production build", () => {
    const runner = read("tools/release/run-vercel-production-build.mjs");

    const build = runner.indexOf('["npm", ["run", "build:vercel"]]');
    const gate = runner.indexOf(
      '["node", ["tools/release/validate-no-bundle-analysis-artifacts.mjs", "dist"]]',
    );

    expect(build).toBeGreaterThanOrEqual(0);
    expect(gate).toBeGreaterThan(build);
  });

  it("keeps public/ free of analysis artifacts copied into dist", () => {
    const publicDir = path.join(ROOT, "public");
    const found: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const entryPath = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(entryPath);
        else if (
          entry.name === "stats.html" ||
          entry.name.startsWith("root-bundle-report.")
        ) {
          found.push(entryPath);
        }
      }
    };
    walk(publicDir);

    expect(found).toEqual([]);
  });
});

describe("validate-no-bundle-analysis-artifacts gate", () => {
  const runGate = (distDir: string) => {
    try {
      const stdout = execFileSync(
        process.execPath,
        [
          path.join(
            ROOT,
            "tools/release/validate-no-bundle-analysis-artifacts.mjs",
          ),
          distDir,
        ],
        { encoding: "utf8" },
      );
      return { status: 0, output: stdout };
    } catch (error) {
      const failure = error as {
        status?: number;
        stdout?: string;
        stderr?: string;
      };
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

  it("passes a clean dist, including the PWA manifest", () => {
    const distDir = makeDist({
      "index.html": "<html></html>",
      "manifest.json": "{}",
      "assets/index-abc.js": "console.log(1);",
    });

    expect(runGate(distDir).status).toBe(0);
  });

  it("rejects stats, manifest and reports left in dist", () => {
    const distDir = makeDist({
      "index.html": "<html></html>",
      "stats.html": "<html>grafo</html>",
      ".vite/manifest.json": "{}",
      "root-bundle-report.json": "{}",
      "aninhado/root-bundle-report.md": "# relatorio",
    });

    const result = runGate(distDir);
    expect(result.status).toBe(1);
    expect(result.output).toContain("stats.html");
    expect(result.output).toContain(".vite/manifest.json");
    expect(result.output).toContain("root-bundle-report.json");
    expect(result.output).toContain("root-bundle-report.md");
  });

  it("rejects a missing dist instead of passing silently", () => {
    const result = runGate(path.join(os.tmpdir(), "acheg-dist-inexistente"));

    expect(result.status).toBe(1);
    expect(result.output).toContain("dist nao encontrado");
  });
});
