import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const VALIDATOR = path.join(
  ROOT,
  "tools/release/validate-dist-public-artifacts.mjs",
);

function runValidator(distDir: string): { status: number; output: string } {
  try {
    const output = execFileSync("node", [VALIDATOR, distDir], {
      encoding: "utf8",
    });
    return { status: 0, output };
  } catch (error) {
    const failure = error as { status?: number; stdout?: string; stderr?: string };
    return {
      status: failure.status ?? 1,
      output: `${failure.stdout ?? ""}${failure.stderr ?? ""}`,
    };
  }
}

function fixtureDist(files: Record<string, string>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "acheg-dist-"));
  for (const [relative, content] of Object.entries(files)) {
    const absolute = path.join(dir, relative);
    fs.mkdirSync(path.dirname(absolute), { recursive: true });
    fs.writeFileSync(absolute, content);
  }
  return dir;
}

const CLEAN_DIST = {
  "index.html": "<html></html>",
  "manifest.json": "{}",
  "release.json": "{}",
  "robots.txt": "User-agent: *",
  "sitemap.xml": "<urlset />",
  "sw.js": "// sw",
  "assets/index-AbCd1234.js": "console.log(1)",
  "assets/index-AbCd1234.css": "body{}",
  "assets/hero-AbCd1234.webp": "webp",
  "auth/login-hero.webp": "webp",
  "territory/heroes/barra.jpg": "jpg",
  ".well-known/security.txt": "Contact: mailto:security@example.invalid",
};

describe("dist public artifacts exposure gate", () => {
  it("accepts only the declared public contract", () => {
    const result = runValidator(fixtureDist(CLEAN_DIST));
    expect(result.status).toBe(0);
  });

  it.each([
    ["auth/README.md", "documentação"],
    ["docs/interno.md", "documentação"],
    [".env.production", "oculta"],
    ["backup.sql", "sensível"],
    ["chave.pem", "sensível"],
    ["assets/fonte.ts", "documentação"],
    ["assets/dados.json", "assets"],
    ["preview.html", "allowlist"],
    ["territory/notas.txt", "imagens"],
    [".vite/manifest.json", "oculta"],
    ["relatorio-final.pdf", "allowlist"],
  ])("rejects %s", (relative, reason) => {
    const result = runValidator(
      fixtureDist({ ...CLEAN_DIST, [relative]: "x" }),
    );
    expect(result.status).toBe(1);
    expect(result.output).toContain(relative);
    expect(result.output).toContain(reason);
  });

  it("rejects an empty dist without index.html", () => {
    const result = runValidator(fixtureDist({}));
    expect(result.status).toBe(1);
    expect(result.output).toContain("index.html");
  });

  it("rejects an empty directory named index.html as incomplete build", () => {
    const dir = fixtureDist({ "assets/index-AbCd1234.js": "console.log(1)" });
    fs.mkdirSync(path.join(dir, "index.html"));
    const result = runValidator(dir);
    expect(result.status).toBe(1);
    expect(result.output).toContain("index.html");
    expect(result.output).toContain("não é arquivo regular");
    expect(result.output).toContain("pasta vazia");
  });

  it("rejects empty undeclared directories in an otherwise clean dist", () => {
    const dir = fixtureDist(CLEAN_DIST);
    fs.mkdirSync(path.join(dir, "interno"));
    fs.mkdirSync(path.join(dir, "assets", "oculto"));
    const result = runValidator(dir);
    expect(result.status).toBe(1);
    expect(result.output).toContain("interno");
    expect(result.output).toContain("assets/oculto");
    expect(result.output).toContain("pasta vazia");
  });

  it.skipIf(process.platform === "win32")("rejects non-regular entries hiding behind allowed names", () => {
    const fifoIndex = fixtureDist({ "assets/index-AbCd1234.js": "x" });
    execFileSync("mkfifo", [path.join(fifoIndex, "index.html")]);
    const indexResult = runValidator(fifoIndex);
    expect(indexResult.status).toBe(1);
    expect(indexResult.output).toContain("não-regular");
    expect(indexResult.output).toContain("não é arquivo regular");

    const fifoAsset = fixtureDist(CLEAN_DIST);
    execFileSync("mkfifo", [path.join(fifoAsset, "assets", "pipe.js")]);
    const assetResult = runValidator(fifoAsset);
    expect(assetResult.status).toBe(1);
    expect(assetResult.output).toContain("assets/pipe.js");
    expect(assetResult.output).toContain("não-regular");
  });

  it("rejects a missing dist by name instead of throwing", () => {
    const result = runValidator(path.join(os.tmpdir(), "acheg-dist-inexistente"));
    expect(result.status).toBe(1);
    expect(result.output).toContain("dist ausente");
  });

  it("runs as the final step of the canonical production runner", () => {
    const runner = fs.readFileSync(
      path.join(ROOT, "tools/release/run-vercel-production-build.mjs"),
      "utf8",
    );
    const releaseIdentity = runner.indexOf("generate-release-identity.mjs");
    const gate = runner.indexOf("validate-dist-public-artifacts.mjs");
    expect(releaseIdentity).toBeGreaterThanOrEqual(0);
    expect(gate).toBeGreaterThan(releaseIdentity);
  });

  it("keeps documentation out of public/, which is copied verbatim to dist", () => {
    const publicDir = path.join(ROOT, "public");
    const docs: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const absolute = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(absolute);
        else if (/\.(md|markdown|mdx)$/i.test(entry.name)) {
          docs.push(path.relative(ROOT, absolute));
        }
      }
    };
    walk(publicDir);
    expect(docs).toEqual([]);
  });
});
