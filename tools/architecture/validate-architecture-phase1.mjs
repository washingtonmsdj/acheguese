#!/usr/bin/env node

import { spawnSync } from "node:child_process";

// Fase 1 gate: roda TODOS os subcomandos e coleta todas as falhas antes de
// sair. Antes o runner parava no primeiro erro (process.exit imediato), o que
// mascarava os demais: cada correção só revelava o próximo problema e a
// anotação do CI era genérica. Nenhum guard foi afrouxado — os comandos são
// exatamente os mesmos, na mesma ordem; só a coleta/resumo mudou.
const PHASE1_COMMANDS = [
  ["validate:deps", "npm", ["run", "-s", "validate:deps"]],
  ["reverse-layer-imports", "node", ["tools/architecture/validate-reverse-layer-imports.mjs", "--json"]],
  ["business-module-boundaries", "npm", ["exec", "--", "tsx", "tools/architecture/validate-business-module-boundaries.ts"]],
  ["territory-ssot", "npm", ["exec", "--", "tsx", "tools/architecture/validate-territory-ssot.ts"]],
  ["public-url-ssot", "npm", ["exec", "--", "tsx", "tools/architecture/validate-public-url-ssot.ts"]],
  ["analytics-ssot", "npm", ["exec", "--", "tsx", "tools/architecture/validate-analytics-ssot.ts"]],
  ["active-visual-import-graph", "npm", ["exec", "--", "tsx", "tools/architecture/validate-active-visual-import-graph.ts"]],
  [
    "architecture-vitest",
    "npm",
    [
      "exec",
      "--",
      "vitest",
      "run",
      "tests/architecture/reverse-layer-imports.test.ts",
      "tests/architecture/reverse-layer-validator-fail-closed.test.ts",
      "tests/architecture/g3-owner-facades.test.ts",
      "tests/architecture/business-module-boundary-ratchet.test.ts",
      "tests/architecture/architecture-validator-coverage.test.ts",
      "tests/architecture/session-ssot-ownership.test.ts",
      "tests/architecture/auth-session-authority.test.ts",
      "tests/architecture/live-documentation-hygiene.test.ts",
    ],
  ],
  ["architecture:incremental", "npm", ["run", "-s", "validate:architecture:incremental", "--", "--strict", "--json"]],
  ["architecture:governance", "npm", ["run", "-s", "validate:architecture:governance", "--", "--json"]],
  ["validate:taxonomy", "npm", ["run", "-s", "validate:taxonomy"]],
  ["validate:docs-structure", "npm", ["run", "-s", "validate:docs-structure"]],
  ["validate:workflow:references", "npm", ["run", "-s", "validate:workflow:references"]],
  ["validate:docs-live-links", "npm", ["run", "-s", "validate:docs-live-links"]],
  ["validate:ssot", "npm", ["run", "-s", "validate:ssot"]],
  ["check:ssot", "npm", ["run", "-s", "check:ssot"]],
  ["validate:session-context", "npm", ["run", "-s", "validate:session-context"]],
  ["validate:upload:ssot", "npm", ["run", "-s", "validate:upload:ssot"]],
  ["validate:hardcodes", "npm", ["run", "-s", "validate:hardcodes"]],
  ["architecture:file-sizes", "npm", ["run", "-s", "validate:architecture:file-sizes"]],
  ["typecheck:app", "npm", ["run", "-s", "typecheck:app", "--", "--pretty", "false"]],
  ["lint", "npm", ["run", "-s", "lint"]],
  ["report:architecture:hardening", "npm", ["run", "-s", "report:architecture:hardening"]],
];

function formatDuration(ms) {
  return ms < 1000 ? `${ms}ms` : `${(ms / 1000).toFixed(1)}s`;
}

function runCommand(name, command, args, index, total) {
  const label = `${command} ${args.join(" ")}`;
  console.log(`\n==> [${index}/${total}] ${name}: ${label}`);

  const startedAt = Date.now();
  const result =
    process.platform === "win32"
      ? spawnSync("cmd.exe", ["/d", "/s", "/c", label], { stdio: "inherit" })
      : spawnSync(command, args, { stdio: "inherit" });
  const durationMs = Date.now() - startedAt;

  const exitCode = result.status ?? 1;
  const ok = !result.error && exitCode === 0;
  if (result.error) {
    console.error(`[FAIL] ${name}: erro ao executar (${result.error.message})`);
  } else if (!ok) {
    console.error(
      `[FAIL] ${name} (exit=${exitCode}${result.signal ? `, signal=${result.signal}` : ""}, ${formatDuration(durationMs)})`,
    );
  } else {
    console.log(`[OK] ${name} (${formatDuration(durationMs)})`);
  }

  return { name, label, ok, exitCode, signal: result.signal ?? null, durationMs };
}

console.log(
  `FASE 1 Gate-First: validating architecture hardening (${PHASE1_COMMANDS.length} subcomandos, coletando todas as falhas)...`,
);

const startedAt = Date.now();
const results = PHASE1_COMMANDS.map(([name, command, args], i) =>
  runCommand(name, command, args, i + 1, PHASE1_COMMANDS.length),
);
const totalMs = Date.now() - startedAt;

const passed = results.filter((r) => r.ok);
const failed = results.filter((r) => !r.ok);

console.log("\n================ FASE 1 — RESUMO ================");
for (const r of results) {
  const mark = r.ok ? "OK  " : "FAIL";
  const exit = r.ok ? "" : ` exit=${r.exitCode}${r.signal ? ` signal=${r.signal}` : ""}`;
  console.log(`[${mark}] ${r.name}${exit} (${formatDuration(r.durationMs)})`);
}
console.log(
  `\n${passed.length}/${results.length} subcomandos verdes, ${failed.length} falharam, total ${formatDuration(totalMs)}.`,
);

if (failed.length > 0) {
  console.error(`\n[FAIL] FASE 1: ${failed.map((r) => r.name).join(", ")}`);
  // Preserva o exit code da primeira falha, como o runner antigo fazia.
  process.exit(failed[0].exitCode || 1);
}

console.log("\n[OK] FASE 1 architecture hardening validation complete.");
