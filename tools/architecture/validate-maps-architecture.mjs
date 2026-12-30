#!/usr/bin/env node

/**
 * Script de Validação de Arquitetura de Maps
 *
 * Valida (fail-closed, sem verde falso):
 * 1. Lint do módulo maps: 0 erros E 0 warnings (--max-warnings=0), em todas
 *    as extensões executáveis (.ts/.tsx/.mts/.cts/.js/.jsx/.mjs/.cjs)
 * 2. Testes do módulo maps: resumo do Vitest presente, >0 testes, todos
 *    passando — skipped/todo/failed ou resumo ausente/inconsistente reprova
 * 3. Fixtures negativos: cada violação intencional deve disparar a regra Maps
 *    esperada como erro (severity 2), sem erro fatal de parse/config
 */

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const eslintCli = resolve(repositoryRoot, 'node_modules/eslint/bin/eslint.js');
const vitestCli = resolve(repositoryRoot, 'node_modules/vitest/vitest.mjs');

const COLORS = {
  reset: '\x1b[0m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  cyan: '\x1b[36m',
};

function log(message, color = 'reset') {
  console.log(`${COLORS[color]}${message}${COLORS.reset}`);
}

function section(title) {
  console.log('\n' + '='.repeat(60));
  log(title, 'cyan');
  console.log('='.repeat(60) + '\n');
}

function decodeCommandOutput(value) {
  if (!value) return '';
  return typeof value === 'string' ? value : value.toString('utf-8');
}

export const MAPS_LINT_EXTENSIONS = [
  'ts',
  'tsx',
  'mts',
  'cts',
  'js',
  'jsx',
  'mjs',
  'cjs',
];

export const MAPS_LINT_TARGETS = ['src/core/maps', 'src/integrations/maps'].map(
  (dir) => `${dir}/**/*.{${MAPS_LINT_EXTENSIONS.join(',')}}`,
);

export function buildMapsLintArgs(eslintCliPath) {
  return [
    eslintCliPath,
    ...MAPS_LINT_TARGETS,
    '--config',
    'eslint.config.js',
    // Warning de regra maps/* também é violação: sem isto o ESLint sai 0.
    '--max-warnings=0',
  ];
}

const ANSI_PATTERN = /\u001b\[[0-9;]*m/g;

export function parseVitestTestSummary(output) {
  if (typeof output !== 'string') return null;
  const clean = output.replace(ANSI_PATTERN, '');
  const matches = [...clean.matchAll(/^\s*Tests\s+(.+?)\s*\((\d+)\)\s*$/gm)];
  if (matches.length === 0) return null;
  const [, breakdown, totalRaw] = matches[matches.length - 1];
  const summary = { passed: 0, failed: 0, skipped: 0, todo: 0, total: Number(totalRaw) };
  for (const part of breakdown.split('|')) {
    const partMatch = part.trim().match(/^(\d+)\s+(passed|failed|skipped|todo)$/);
    if (!partMatch) return null;
    summary[partMatch[2]] = Number(partMatch[1]);
  }
  const counted = summary.passed + summary.failed + summary.skipped + summary.todo;
  if (counted !== summary.total) return null;
  return summary;
}

export function isVitestSummaryPassing(summary) {
  return Boolean(
    summary &&
      summary.total > 0 &&
      summary.passed === summary.total &&
      summary.failed === 0 &&
      summary.skipped === 0 &&
      summary.todo === 0,
  );
}

export function evaluateFixtureReport(report, expectedRule) {
  if (!Array.isArray(report) || report.length === 0) {
    return { detected: false, actualRules: [], fatal: true };
  }
  const messages = report.flatMap((entry) => entry?.messages ?? []);
  const fatal = messages.some((message) => message?.fatal);
  const detectedMessage = messages.find(
    (message) => message?.ruleId === expectedRule && message?.severity === 2,
  );
  return {
    // Erro fatal (parse/config) não prova detecção da regra.
    detected: Boolean(detectedMessage) && !fatal,
    message: detectedMessage?.message,
    actualRules: [...new Set(messages.map((m) => m?.ruleId).filter(Boolean))],
    fatal,
  };
}

function runCommand(args, description, timeoutMs) {
  try {
    log(`▶ ${description}...`, 'blue');
    const output = execFileSync(process.execPath, args, {
      cwd: repositoryRoot,
      encoding: 'utf-8',
      stdio: 'pipe',
      timeout: timeoutMs,
      windowsHide: true,
    });
    log(`✅ ${description} - SUCESSO`, 'green');
    return { success: true, output };
  } catch (error) {
    log(`❌ ${description} - FALHA`, 'red');
    const stdout = decodeCommandOutput(error.stdout);
    const stderr = decodeCommandOutput(error.stderr) || error.message;
    return {
      success: false,
      output: [stdout, stderr].filter(Boolean).join('\n'),
    };
  }
}

function validateIntentionalViolation({ fixture, virtualFilename, expectedRule }) {
  const description = `Testando detecção de violação: ${fixture.split('/').pop()}`;
  const fixturePath = resolve(repositoryRoot, fixture);

  if (!existsSync(fixturePath)) {
    log(`⚠️  Arquivo de teste não encontrado: ${fixture}`, 'yellow');
    return false;
  }

  const source = readFileSync(fixturePath, 'utf-8');
  if (source.trim().length === 0) {
    log(`❌ ${description} - fixture vazio: ${fixture}`, 'red');
    return false;
  }

  try {
    log(`▶ ${description}...`, 'blue');
    execFileSync(
      process.execPath,
      [
        eslintCli,
        '--stdin',
        '--stdin-filename',
        virtualFilename,
        '--config',
        'eslint.config.js',
        '--format',
        'json',
      ],
      {
        cwd: repositoryRoot,
        encoding: 'utf-8',
        input: source,
        timeout: 60000,
        windowsHide: true,
      },
    );

    log(`❌ ${description} - violação NÃO detectada`, 'red');
    log(`  Esperava a regra ${expectedRule}, mas o ESLint encerrou com sucesso.`, 'yellow');
    return false;
  } catch (error) {
    const stdout = decodeCommandOutput(error.stdout);
    const stderr = decodeCommandOutput(error.stderr);

    let report;
    try {
      report = JSON.parse(stdout);
    } catch {
      log(`❌ ${description} - ESLint falhou sem relatório JSON válido`, 'red');
      if (stdout) console.log(stdout);
      if (stderr) console.error(stderr);
      return false;
    }

    const evaluation = evaluateFixtureReport(report, expectedRule);

    if (!evaluation.detected) {
      log(`❌ ${description} - regra esperada não detectada como erro`, 'red');
      log(`  Esperada: ${expectedRule} (severity 2, sem erro fatal)`, 'yellow');
      log(
        `  Observadas: ${evaluation.actualRules.join(', ') || '(nenhuma regra identificada)'}${evaluation.fatal ? ' + erro fatal' : ''}`,
        'yellow',
      );
      if (stderr) console.error(stderr);
      return false;
    }

    log(`✅ ${description} - SUCESSO`, 'green');
    log(`  ✅ ${expectedRule}: ${evaluation.message}`, 'green');
    return true;
  }
}

function main() {
  log('\n🗺️  VALIDAÇÃO DE ARQUITETURA DO MÓDULO MAPS\n', 'cyan');

  const results = {
    lint: false,
    tests: false,
    violations: false,
  };

  // ─────────────────────────────────────────────────────────────────────────
  // 1. LINT DO MÓDULO MAPS
  // ─────────────────────────────────────────────────────────────────────────

  section('1. LINT DO MÓDULO MAPS');

  const lintResult = runCommand(
    buildMapsLintArgs(eslintCli),
    'Validando código do módulo maps',
    300000,
  );

  results.lint = lintResult.success;

  if (!lintResult.success) {
    log('\n📋 Output do lint:', 'yellow');
    console.log(lintResult.output);
  }

  // ─────────────────────────────────────────────────────────────────────────
  // 2. TESTES DO MÓDULO MAPS
  // ─────────────────────────────────────────────────────────────────────────

  section('2. TESTES DO MÓDULO MAPS');

  const testResult = runCommand(
    [vitestCli, '--run', 'src/core/maps', '--pool=threads', '--maxWorkers=1'],
    'Executando testes do módulo maps',
    600000,
  );

  // Exit 0 do Vitest não basta: skipped/todo, zero testes ou resumo
  // ausente/inconsistente são verde falso e reprovam.
  const summary = parseVitestTestSummary(testResult.output);
  results.tests = testResult.success && isVitestSummaryPassing(summary);

  if (results.tests) {
    log(`\n📊 Testes: ${summary.passed}/${summary.total} passando (100%)`, 'green');
  } else {
    if (testResult.success) {
      log(
        `\n❌ Resumo de testes não comprova 100%: ${summary ? JSON.stringify(summary) : '(resumo ausente/inconsistente)'}`,
        'red',
      );
    }
    log('\n📋 Output dos testes:', 'yellow');
    console.log(testResult.output);
  }

  // ─────────────────────────────────────────────────────────────────────────
  // 3. VALIDAÇÃO DE VIOLAÇÕES INTENCIONAIS
  // ─────────────────────────────────────────────────────────────────────────

  section('3. VALIDAÇÃO DE VIOLAÇÕES INTENCIONAIS');

  const violations = [
    {
      fixture:
        'tests/architecture/maps-architecture-validation/test-violation-direct-provider.ts',
      // A regra é aplicada a source. O fixture permanece fora de src para não
      // quebrar o lint normal, e o validator fornece um filename virtual seguro.
      virtualFilename:
        'src/core/maps/__architecture_validation__/test-violation-direct-provider.ts',
      expectedRule: 'maps/no-direct-provider-import',
    },
    {
      fixture:
        'tests/architecture/maps-architecture-validation/test-violation-cross-layer.ts',
      // no-cross-layer-import depende semanticamente da camada indicada pelo
      // filename. Simulamos um consumidor modules sem inserir source inválido.
      virtualFilename:
        'src/modules/__architecture_validation__/test-violation-cross-layer.ts',
      expectedRule: 'maps/no-cross-layer-import',
    },
  ];

  results.violations = violations.every(validateIntentionalViolation);

  // ─────────────────────────────────────────────────────────────────────────
  // RESUMO FINAL
  // ─────────────────────────────────────────────────────────────────────────

  section('RESUMO DA VALIDAÇÃO');

  const checks = [
    { name: 'Lint do módulo maps', passed: results.lint },
    { name: 'Testes do módulo maps', passed: results.tests },
    { name: 'Detecção de violações', passed: results.violations },
  ];

  checks.forEach((check) => {
    const icon = check.passed ? '✅' : '❌';
    const color = check.passed ? 'green' : 'red';
    log(`${icon} ${check.name}`, color);
  });

  const allPassed = checks.every((check) => check.passed);

  console.log('\n' + '='.repeat(60));

  if (allPassed) {
    log('\n🎉 VALIDAÇÃO COMPLETA: Arquitetura de maps íntegra!\n', 'green');
    process.exit(0);
  }

  log('\n❌ VALIDAÇÃO FALHOU: Corrija os problemas acima\n', 'red');
  process.exit(1);
}

const isDirectRun =
  process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  main();
}
