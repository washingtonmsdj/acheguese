#!/usr/bin/env node
// Gera public/robots.txt a partir da SSOT (non-indexable-routes.mjs).
// O arquivo gerado continua versionado: o build nao gera, so valida.
// --check compara byte a byte e sai != 0 em drift.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { renderRobotsTxt } from "./non-indexable-routes.mjs";

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const robotsPath = path.join(repoRoot, "public", "robots.txt");
const expected = renderRobotsTxt();

const args = process.argv.slice(2);
if (args.length === 0) {
  fs.writeFileSync(robotsPath, expected);
  console.log("[robots] public/robots.txt generated from SSOT");
} else if (args.length === 1 && args[0] === "--check") {
  const actual = fs.existsSync(robotsPath)
    ? fs.readFileSync(robotsPath, "utf8")
    : "";
  if (actual !== expected) {
    console.error(
      "[robots] public/robots.txt drifted from the SSOT; run npm run generate:robots",
    );
    process.exit(1);
  }
  console.log("[robots] public/robots.txt matches SSOT");
} else {
  console.error(`[robots] unsupported arguments: ${args.join(" ")}`);
  process.exit(1);
}
