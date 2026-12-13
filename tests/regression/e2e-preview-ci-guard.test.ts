import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const read = (path: string) => readFileSync(join(ROOT, path), "utf8");

const packageJson = JSON.parse(read("package.json")) as {
  scripts: Record<string, string>;
};
const runner = read("tools/release/run-preview-e2e.mjs");
const workflow = read(".github/workflows/ssot-tests.yml");
const playwrightConfig = read("playwright.config.ts");

describe("E2E CI runs against a preview build, not the Vite dev server", () => {
  it("test:e2e:ci builds and previews instead of compiling inside the tests", () => {
    const script = packageJson.scripts["test:e2e:ci"];
    expect(script).toContain("node tools/release/run-preview-e2e.mjs");
    expect(script).toContain("--port 8099");
    // Same public suite as before: MVP specs plus the community feed gate.
    expect(script).toContain("tests/e2e/territory-home-operational.spec.ts");
    expect(script).toContain("tests/e2e/launch-scope-public.spec.ts");
    expect(script).toContain("tests/e2e/community-feed-resilience.spec.ts");
    expect(script).not.toContain("npm run dev");
  });

  it("runner builds, waits for HTTP readiness and skips the dev webServer", () => {
    expect(runner).toContain('"build", "--outDir"');
    expect(runner).toContain('"preview"');
    expect(runner).toContain('"--strictPort"');
    expect(runner).toContain("PLAYWRIGHT_SKIP_WEBSERVER");
    expect(runner).toContain("waitForReadiness");
    // Phase timings stay in the CI log so compile time remains visible.
    expect(runner).toContain("build completed in");
    expect(runner).toContain("preview HTTP readiness completed in");
  });

  it("playwright config honours the skip flag and CI invokes the script", () => {
    expect(playwrightConfig).toContain("PLAYWRIGHT_SKIP_WEBSERVER");
    expect(workflow).toContain("npm run test:e2e:ci");
    expect(workflow).toContain("PLAYWRIGHT_BASE_URL: http://127.0.0.1:8099");
  });
});

describe("E2E CI caches are shared and dist reuse is exact-hash only", () => {
  it("runner reuses dist only when explicitly asked and index.html exists", () => {
    expect(runner).toContain('"--reuse-dist"');
    expect(runner).toContain('existsSync(join(repoRoot, dist, "index.html"))');
    expect(runner).toContain("build reused from cache");
    expect(packageJson.scripts["test:e2e:ci"]).toContain("--reuse-dist");
  });

  it("workflow caches Playwright browsers in both browser jobs with one key", () => {
    const keys = workflow.match(/runner\.os \}\}-playwright-/g) ?? [];
    // Cache step + restore prefix, in e2e-tests and authenticated jobs.
    expect(keys.length).toBeGreaterThanOrEqual(4);
    expect(workflow).toContain("path: ~/.cache/ms-playwright");
    expect(workflow).toContain("playwright install-deps chromium");
    expect(workflow).toContain("cache-hit != 'true'");
  });

  it("dist cache key hashes every build input and has no restore-keys fallback", () => {
    const distBlock = workflow.slice(workflow.indexOf("Cache E2E preview build"));
    const keyLine = distBlock.split("\n").find((line) => line.includes("key: e2e-dist-"));
    expect(keyLine).toBeTruthy();
    for (const input of ["src/**", "public/**", "index.html", "vite.config.ts", "package-lock.json", ".env.production"]) {
      expect(keyLine).toContain(input);
    }
    // No partial restore: a stale bundle must never be reused.
    const block = distBlock.slice(0, distBlock.indexOf("- name: Run deterministic"));
    expect(block).not.toContain("restore-keys");
  });
});

describe("Playwright browser cache covers every ephemeral workflow (onda 5)", () => {
  const ubuntuWorkflows = [
    ".github/workflows/ssot-tests.yml",
    ".github/workflows/auth-concept-regression.yml",
    ".github/workflows/visual-regression-onboarding.yml",
  ];
  const sharedKey = "key: ${{ runner.os }}-playwright-${{ hashFiles('package-lock.json') }}";

  it("ephemeral Ubuntu jobs share one cache key/path and install deps on hit", () => {
    for (const path of ubuntuWorkflows) {
      const text = read(path);
      expect(text, path).toContain("uses: actions/cache@v4");
      expect(text, path).toContain("path: ~/.cache/ms-playwright");
      expect(text, path).toContain(sharedKey);
      // Exact hit still needs apt system libraries; miss/partial installs all.
      expect(text, path).toContain("cache-hit != 'true'");
      expect(text, path).toContain("playwright install --with-deps chromium");
      expect(text, path).toContain("cache-hit == 'true'");
      expect(text, path).toContain("playwright install-deps chromium");
    }
  });

  it("ephemeral Windows job caches the Windows browser dir with the same key shape", () => {
    const text = read(".github/workflows/certify-heavy-pr-auto.yml");
    expect(text).toContain("runs-on: windows-latest");
    expect(text).toContain("path: ~/AppData/Local/ms-playwright");
    expect(text).toContain(sharedKey);
    expect(text).toContain("cache-hit != 'true'");
    // No apt deps on Windows: install-deps must not sneak in.
    expect(text).not.toContain("install-deps");
  });

  it("self-hosted certify-heavy intentionally has no cloud cache (persistent disk)", () => {
    const text = read(".github/workflows/certify-heavy.yml");
    expect(text).toContain("self-hosted");
    expect(text).toContain("No actions/cache here on purpose");
    expect(text).not.toContain("uses: actions/cache");
    expect(text).toContain("npx playwright install chromium");
  });
});
