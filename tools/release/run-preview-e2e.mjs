#!/usr/bin/env node
/**
 * Preview-build E2E runner (cross-platform twin of run-preview-e2e.ps1).
 *
 * The Vite dev server compiles modules on first request, so every E2E run
 * pays that compile inside the tests (slow, flaky under load). This runner
 * builds once, serves the production bundle with `vite preview`, waits for
 * HTTP readiness and only then starts Playwright with
 * PLAYWRIGHT_SKIP_WEBSERVER=1 (playwright.config.ts honours that flag).
 *
 * Usage:
 *   node tools/release/run-preview-e2e.mjs --name ci --port 8099 \
 *     --dist .e2e-dist/ci [--reuse-dist] -- test <spec...> --project=chromium
 *
 * --reuse-dist skips the build when <dist>/index.html already exists. CI
 * restores that directory from actions/cache keyed by a hash of every build
 * input, so an exact cache hit means the bundle is byte-identical to what a
 * fresh build of the same inputs would serve; a miss rebuilds as before.
 *
 * Everything after `--` is passed verbatim to the Playwright CLI.
 * Each phase prints its elapsed seconds so CI logs show where time goes.
 */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, createWriteStream } from "node:fs";
import { join } from "node:path";

const repoRoot = process.cwd();
const viteEntry = join(repoRoot, "node_modules", "vite", "bin", "vite.js");
const playwrightEntry = join(
  repoRoot,
  "node_modules",
  "@playwright",
  "test",
  "cli.js",
);

function parseArgs(argv) {
  const separator = argv.indexOf("--");
  const own = separator === -1 ? argv : argv.slice(0, separator);
  const playwrightArgs = separator === -1 ? [] : argv.slice(separator + 1);
  const options = { name: "preview", port: 8099, dist: ".e2e-dist/preview", reuseDist: false };
  for (let i = 0; i < own.length; i += 1) {
    const flag = own[i];
    const value = own[i + 1];
    if (flag === "--name" && value) options.name = value;
    else if (flag === "--port" && value) options.port = Number(value);
    else if (flag === "--dist" && value) options.dist = value;
    else if (flag === "--reuse-dist") { options.reuseDist = true; continue; }
    else throw new Error(`Unknown or incomplete argument: ${flag}`);
    i += 1;
  }
  if (!/^[a-z0-9-]+$/.test(options.name)) {
    throw new Error(`Invalid --name: ${options.name}`);
  }
  if (!Number.isInteger(options.port) || options.port < 1 || options.port > 65535) {
    throw new Error(`Invalid --port: ${options.port}`);
  }
  if (playwrightArgs.length === 0) {
    throw new Error("Missing Playwright arguments after --");
  }
  return { ...options, playwrightArgs };
}

function run(command, args, env) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: repoRoot, env, stdio: "inherit" });
    child.on("error", reject);
    child.on("close", (code) => resolve(code ?? 1));
  });
}

async function waitForReadiness(url, preview, timeoutMs = 120_000) {
  const deadline = Date.now() + timeoutMs;
  let lastError = "no response yet";
  while (Date.now() < deadline) {
    if (preview.exitCode !== null) {
      throw new Error(
        `Preview exited before HTTP readiness with code ${preview.exitCode}.`,
      );
    }
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(5_000) });
      if (response.status === 200) return;
      lastError = `HTTP ${response.status}`;
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(
    `Preview did not return HTTP 200 from ${url} within ${timeoutMs / 1000}s. Last error: ${lastError}`,
  );
}

const seconds = (startedAt) => ((Date.now() - startedAt) / 1000).toFixed(3);

async function main() {
  const { name, port, dist, reuseDist, playwrightArgs } = parseArgs(process.argv.slice(2));

  for (const [label, entry] of [
    ["Vite", viteEntry],
    ["Playwright", playwrightEntry],
  ]) {
    if (!existsSync(entry)) {
      throw new Error(`${label} CLI not found at ${entry}. Run npm ci first.`);
    }
  }

  const env = {
    ...process.env,
    // The E2E bundle needs neither the gzip size report nor sourcemaps;
    // both only add build time. Callers can still override explicitly.
    VITE_SKIP_COMPRESSED_SIZE: process.env.VITE_SKIP_COMPRESSED_SIZE || "true",
    VITE_SKIP_SOURCEMAP: process.env.VITE_SKIP_SOURCEMAP || "true",
    PLAYWRIGHT_SKIP_WEBSERVER: "1",
    PLAYWRIGHT_BASE_URL:
      process.env.PLAYWRIGHT_BASE_URL || `http://127.0.0.1:${port}`,
  };

  const buildStartedAt = Date.now();
  const reused = reuseDist && existsSync(join(repoRoot, dist, "index.html"));
  const buildCode = reused ? 0 : await run(
    process.execPath,
    [viteEntry, "build", "--outDir", dist, "--logLevel", "error"],
    env,
  );
  console.log(
    reused
      ? `${name} build reused from cache in ${seconds(buildStartedAt)}s (dist already present).`
      : `${name} build completed in ${seconds(buildStartedAt)}s.`,
  );
  if (buildCode !== 0) {
    throw new Error(`${name} Vite build failed with exit code ${buildCode}.`);
  }

  const logsDir = join(repoRoot, ".e2e-logs");
  mkdirSync(logsDir, { recursive: true });
  const previewLog = createWriteStream(join(logsDir, `${name}-preview.log`));

  const previewStartedAt = Date.now();
  const preview = spawn(
    process.execPath,
    [
      viteEntry,
      "preview",
      "--host",
      "127.0.0.1",
      "--port",
      String(port),
      "--strictPort",
      "--outDir",
      dist,
      "--logLevel",
      "error",
    ],
    { cwd: repoRoot, env, stdio: ["ignore", "pipe", "pipe"] },
  );
  preview.stdout.pipe(previewLog);
  preview.stderr.pipe(previewLog);

  try {
    await waitForReadiness(`http://127.0.0.1:${port}/`, preview);
    console.log(
      `${name} preview HTTP readiness completed in ${seconds(previewStartedAt)}s.`,
    );

    const playwrightStartedAt = Date.now();
    const playwrightCode = await run(
      process.execPath,
      [playwrightEntry, ...playwrightArgs],
      env,
    );
    console.log(
      `${name} Playwright completed in ${seconds(playwrightStartedAt)}s.`,
    );
    if (playwrightCode !== 0) {
      throw new Error(
        `${name} Playwright gate failed with exit code ${playwrightCode}.`,
      );
    }
  } finally {
    if (preview.exitCode === null) {
      preview.kill("SIGTERM");
      await Promise.race([
        new Promise((resolve) => preview.on("close", resolve)),
        new Promise((resolve) => setTimeout(resolve, 5_000)).then(() => {
          if (preview.exitCode === null) preview.kill("SIGKILL");
        }),
      ]);
    }
    previewLog.end();
    console.log(`${name} preview process stopped.`);
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
