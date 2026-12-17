#!/usr/bin/env node
// Skip e2e visível: lê o JSON do reporter do Playwright e imprime
// passed/failed/skipped/flaky + tabela de skipped (arquivo, título, motivo).
// Uso: node tools/ci/e2e-skip-summary.mjs [results.json] --baseline <job>
//      node tools/ci/e2e-skip-summary.mjs [results.json] [--fail-on-skip]
// --baseline <job>: avalia contra tools/ci/e2e-skip-baseline.mjs (SSOT por
//   job: gate teto 0 / unmeasured reporta + candidato / ratchet reprova
//   skip novo ou acima do teto). Job desconhecido ou flag desconhecida
//   reprova (exit 2): typo em workflow nunca vira report-only silencioso.
// --fail-on-skip: legado do gate público, mantido para invocação manual;
//   workflows usam --baseline. Combinar os dois é ambíguo: exit 2.
// Anexa ao GITHUB_STEP_SUMMARY quando presente. Nunca imprime valores de
// env; o candidato de baseline leva só arquivo/título, nunca o motivo.
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { e2eIgnorePolicy } from "./e2e-ignore-policy.mjs";
import {
  E2E_SKIP_BASELINES,
  baselineCandidate,
  evaluateSkipBaseline,
} from "./e2e-skip-baseline.mjs";

const args = process.argv.slice(2);
let failOnSkip = false;
let baselineJob = null;
let input = null;
for (let i = 0; i < args.length; i += 1) {
  const arg = args[i];
  if (arg === "--fail-on-skip") failOnSkip = true;
  else if (arg === "--baseline") {
    baselineJob = args[i + 1] ?? null;
    i += 1;
    if (!baselineJob || baselineJob.startsWith("--")) {
      console.error("E2E_SKIP_SUMMARY --baseline exige <job>");
      process.exit(2);
    }
  } else if (arg.startsWith("--")) {
    console.error(`E2E_SKIP_SUMMARY flag desconhecida: ${arg}`);
    process.exit(2);
  } else if (input === null) input = arg;
  else {
    console.error(`E2E_SKIP_SUMMARY argumento extra: ${arg}`);
    process.exit(2);
  }
}
input ??= "test-results/e2e-results.json";
if (failOnSkip && baselineJob) {
  console.error("E2E_SKIP_SUMMARY --fail-on-skip e --baseline são mutuamente exclusivos");
  process.exit(2);
}
const baselineEntry = baselineJob ? E2E_SKIP_BASELINES[baselineJob] : null;
if (baselineJob && !baselineEntry) {
  console.error(
    `E2E_SKIP_SUMMARY baseline desconhecido: ${baselineJob} (registrar em tools/ci/e2e-skip-baseline.mjs)`,
  );
  process.exit(2);
}

if (!existsSync(input)) {
  console.error(`E2E_SKIP_SUMMARY missing input: ${input} (reporter JSON não rodou?)`);
  process.exit(2);
}

const report = JSON.parse(readFileSync(input, "utf8"));
const counts = { passed: 0, failed: 0, skipped: 0, flaky: 0 };
const skipped = [];

function walk(suite) {
  for (const spec of suite.specs ?? []) {
    for (const test of spec.tests ?? []) {
      // status do TestCase no JSON reporter: expected|unexpected|flaky|skipped
      if (test.status === "skipped") {
        counts.skipped += 1;
        const reason =
          (test.annotations ?? []).find((a) => a.type === "skip")?.description ??
          "(sem motivo registrado)";
        skipped.push({ file: spec.file ?? suite.file ?? "?", title: spec.title, reason });
      } else if (test.status === "flaky") counts.flaky += 1;
      else if (test.status === "unexpected") counts.failed += 1;
      else counts.passed += 1;
    }
  }
  for (const child of suite.suites ?? []) walk(child);
}
for (const suite of report.suites ?? []) walk(suite);

// Ignore visível: padrões condicionais ativos neste ambiente (mesma política
// do playwright.config.ts). Spec ignorado não aparece no JSON — sem isto o
// verde esconde o que nem rodou. Motivo = nome da flag/kind, nunca valor.
const activeIgnores = e2eIgnorePolicy().filter((entry) => entry.active);
const cell = (value) => String(value).replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
const lines = [
  `E2E_SKIP_SUMMARY passed=${counts.passed} failed=${counts.failed} skipped=${counts.skipped} flaky=${counts.flaky} ignoredPatterns=${activeIgnores.length}` +
    (baselineJob ? ` baselineJob=${baselineJob} baselineMode=${baselineEntry.mode}` : ""),
];
if (activeIgnores.length > 0) {
  lines.push("", "| Padrão ignorado (testIgnore ativo) | Motivo |", "|---|---|");
  for (const entry of activeIgnores) lines.push(`| ${cell(entry.id)} | ${cell(entry.reason)} |`);
}
if (skipped.length > 0) {
  lines.push("", "| Arquivo | Teste | Motivo do skip |", "|---|---|---|");
  for (const s of skipped) lines.push(`| ${cell(s.file)} | ${cell(s.title)} | ${cell(s.reason)} |`);
}

let verdict = null;
if (baselineJob) {
  verdict = evaluateSkipBaseline(baselineJob, baselineEntry, skipped);
  if (baselineEntry.mode === "unmeasured") {
    lines.push(
      "",
      `E2E_SKIP_BASELINE_UNMEASURED job=${baselineJob} skipped=${counts.skipped} — baseline ainda não medida em run real; candidato abaixo (medir em run verde conhecida, com data/fonte, no registry):`,
      `E2E_SKIP_BASELINE_CANDIDATE ${JSON.stringify(
        baselineCandidate(baselineJob, skipped, activeIgnores.map((entry) => entry.id)),
      )}`,
    );
  } else {
    lines.push(
      "",
      `E2E_SKIP_BASELINE job=${baselineJob} mode=${baselineEntry.mode} maxSkipped=${baselineEntry.maxSkipped} skipped=${counts.skipped} ok=${verdict.ok}`,
    );
    for (const id of verdict.newIdentities) lines.push(`- skip novo fora da baseline: ${cell(id)}`);
    if (verdict.overCeiling) lines.push(`- contagem acima do teto (${baselineEntry.maxSkipped})`);
    for (const id of verdict.staleIdentities)
      lines.push(`- baseline stale (baixar teto/remover): ${cell(id)}`);
  }
}

const out = lines.join("\n");
console.log(out);
if (process.env.GITHUB_STEP_SUMMARY) {
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## E2E skip summary\n\n${out}\n`);
}
if (failOnSkip && counts.skipped > 0) {
  console.error("E2E_SKIP_SUMMARY gate: skipped > 0 reprova neste job");
  process.exit(1);
}
if (verdict && !verdict.ok) {
  console.error(`E2E_SKIP_SUMMARY baseline: job ${baselineJob} reprovou (skip novo ou teto)`);
  process.exit(1);
}
