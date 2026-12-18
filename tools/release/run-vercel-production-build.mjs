import { spawnSync } from "node:child_process";

const AUDIT_MAX_ATTEMPTS = 3;
const AUDIT_RETRY_DELAY_MS = 2_000;
const TRANSIENT_AUDIT_PATTERNS = [
  /\b429\b/i,
  /\b50[234]\b/i,
  /service unavailable/i,
  /audit endpoint returned an error/i,
  /eai_again/i,
  /econnreset/i,
  /etimedout/i,
  /socket hang up/i,
];

const steps = [
  ["node", ["--check", "tools/release/supabase-edge-admin-canary-deploy.mjs"]],
  ["npm", ["run", "security:validate"]],
  ["npm", ["run", "lint:security"]],
  ["npm", ["audit", "--omit=dev", "--audit-level=moderate"]],
  ["npm", ["run", "validate:upload:ssot"]],
  ["npm", ["run", "validate:architecture:core-platform"]],
  // Sitemap is a committed snapshot (public/sitemap.xml +
  // tools/release/sitemap-snapshot.json), refreshed outside the build by
  // `npm run refresh:sitemap-snapshot`. The build must not depend on the
  // territorial data plane (#305); it only validates the snapshot.
  ["node", ["tools/release/validate-production-sitemap.mjs", "public"]],
  // Grupo especifico de crawler nao herda as regras do "*": um grupo
  // Googlebot/Bingbot so com Allow liberava os prefixos privados.
  ["node", ["tools/release/validate-robots-txt.mjs", "public"]],
  ["npm", ["run", "build:vercel"]],
  ["node", ["tools/release/validate-bundle-budget.mjs", "dist"]],
  // Sourcemap e so para upload ao Sentry: se a delecao pos-upload falhar
  // (o plugin engole o erro por arquivo), o mapa iria ao ar com cache
  // immutable. Este gate reprova o deploy com qualquer mapa/referencia
  // restante em qualquer ponto do dist.
  ["node", ["tools/release/validate-no-exposed-sourcemaps.mjs", "dist"]],
  // Stats/manifest/relatorio de analise sao artefatos internos
  // (.bundle-analysis/, fora do dist). Se ANALYZE_BUNDLE vazar para o
  // ambiente do provider ou um artefato for copiado de public/, o deploy
  // reprova aqui em vez de servir o grafo de modulos em /stats.html.
  ["node", ["tools/release/validate-no-bundle-analysis-artifacts.mjs", "dist"]],
  ["node", ["tools/release/generate-release-identity.mjs"]],
  ["node", ["tools/release/validate-production-sitemap.mjs", "dist"]],
  ["node", ["tools/release/validate-robots-txt.mjs", "dist"]],
  // Último gate sobre o estado final do dist (já com release.json): tudo
  // que está ali é servido publicamente, então só artefato declarado passa.
  ["node", ["tools/release/validate-dist-public-artifacts.mjs", "dist"]],
];

function waitBeforeAuditRetry() {
  const blocker = new Int32Array(new SharedArrayBuffer(4));
  Atomics.wait(blocker, 0, 0, AUDIT_RETRY_DELAY_MS);
}

function isAuditStep(command, args) {
  return command === "npm" && args[0] === "audit";
}

function runStandardStep(command, args) {
  return spawnSync(command, args, {
    stdio: "inherit",
    shell: false,
  });
}

function runAuditStep(command, args) {
  for (let attempt = 1; attempt <= AUDIT_MAX_ATTEMPTS; attempt += 1) {
    const result = spawnSync(command, args, {
      encoding: "utf8",
      maxBuffer: 10 * 1024 * 1024,
      shell: false,
    });

    if (result.stdout) process.stdout.write(result.stdout);
    if (result.stderr) process.stderr.write(result.stderr);

    if (result.error || result.status === 0) {
      return result;
    }

    const combinedOutput = `${result.stdout ?? ""}\n${result.stderr ?? ""}`;
    const transient = TRANSIENT_AUDIT_PATTERNS.some((pattern) =>
      pattern.test(combinedOutput),
    );

    if (!transient || attempt === AUDIT_MAX_ATTEMPTS) {
      return result;
    }

    console.warn(
      `[vercel-build] npm audit provider failure is transient; retrying (${attempt + 1}/${AUDIT_MAX_ATTEMPTS})`,
    );
    waitBeforeAuditRetry();
  }

  throw new Error("unreachable npm audit retry state");
}

for (const [command, args] of steps) {
  console.log(`\n[vercel-build] ${command} ${args.join(" ")}`);
  const result = isAuditStep(command, args)
    ? runAuditStep(command, args)
    : runStandardStep(command, args);

  if (result.error) {
    console.error(`[vercel-build] failed to start ${command}:`, result.error);
    process.exit(1);
  }

  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}
