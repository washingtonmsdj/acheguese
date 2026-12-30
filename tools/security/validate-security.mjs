#!/usr/bin/env node

/**
 * SECURITY VALIDATION SCRIPT
 *
 * Valida configuracoes criticas de seguranca antes de deploy.
 */

import { existsSync, readFileSync, readdirSync, statSync } from 'fs';
import { dirname, extname, join } from 'path';
import { fileURLToPath } from 'url';
import {
  validateEdgeFunctionAuthConfigContract,
  validateNoJwtEdgeFunctionControls,
} from './edge-function-auth-config.mjs';
import {
  loadEdgeFunctionAuthPolicy,
  validateEdgeFunctionServiceRoleCoverage,
} from './edge-function-auth-policy.mjs';
import {
  loadServiceRoleBoundaryPolicy,
  shouldScanServiceRoleBoundaryFile,
  validateServiceRoleBoundaryFiles,
} from './service-role-boundary.mjs';
import {
  shouldScanSupabaseAccessBoundaryFile,
  validateSupabaseAccessBoundaryFiles,
} from './supabase-access-boundary.mjs';
import {
  shouldScanEdgeFunctionBrokerBoundaryFile,
  validateEdgeFunctionBrokerBoundaryFiles,
} from './edge-function-broker-boundary.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const ROOT_DIR = join(__dirname, '../..');

const CHECKS = [
  {
    id: 'hardcoded-secrets',
    name: 'Credenciais hardcoded',
    severity: 'CRITICO',
    patterns: [
      /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g,
      /-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----\s*[A-Za-z0-9+/=]{40,}/g,
      /sb_secret_[A-Za-z0-9_-]{20,}/g,
      /sk_live_[A-Za-z0-9]+/g,
      /sk_test_[A-Za-z0-9]+/g,
      /whsec_[A-Za-z0-9]+/g,
      /sk-user-[A-Za-z0-9_-]{20,}/g,
      /["'`]?(api[_-]?key|apikey|api[_-]?secret)["'`]?\s*[:=]\s*["'`][A-Za-z0-9_-]{20,}["'`]/gi,
    ],
    exclude: [
      '.env.example',
      '.env.local.example',
      '.env.remote.example',
      '.gitleaks.toml',
      'tools/security/validate-security.mjs',
      'tools/security/sanitize-secrets.ts',
      'docs/',
      '.md',
    ],
  },
  {
    id: 'cors-wildcard',
    name: 'CORS permissivo com wildcard',
    severity: 'CRITICO',
    patterns: [
      /access-control-allow-origin["'`]?\s*\]?\s*(?::|,|=)\s*(?:["'`]\*["'`]|\*(?=[\s,}\]]|$))/gi,
    ],
    exclude: ['tools/security/validate-security.mjs', 'docs/', '.md'],
  },
  {
    id: 'vite-service-role',
    name: 'Uso de VITE_SUPABASE_SERVICE_ROLE_KEY',
    severity: 'ALTO',
    patterns: [/\bVITE_SUPABASE_SERVICE_ROLE_KEY\b/g],
    exclude: [
      'docs/',
      '.md',
      'tools/security/validate-security.mjs',
      'tools/security/service-role-boundary.mjs',
    ],
  },
];

const SCAN_PREFIXES = [
  'supabase/functions/',
  'src/',
  'tools/',
  'public/',
  '.github/',
  '.env',
  'index.html',
  'vercel.json',
];

const SCAN_EXTENSIONS = new Set([
  '.ts',
  '.tsx',
  '.mts',
  '.cts',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.yml',
  '.yaml',
  '.toml',
  '.sql',
  '.ps1',
  '.sh',
  '.json',
  '.html',
  '.env',
]);

const VERSIONABLE_ENV_FILES = ['.env', '.env.production'];
const SENSITIVE_ENV_NAME_PATTERN =
  /(^|_)(SECRET|TOKEN|PASSWORD|PRIVATE|SERVICE_ROLE|API_KEY|APIKEY|WEBHOOK_SECRET)(_|$)/i;
const EDGE_FUNCTION_AUTH_POLICY_PATH = join(
  ROOT_DIR,
  'docs/09-reference/governance/security/EDGE_FUNCTION_AUTH_POLICY.json',
);
const EDGE_FUNCTION_AUTH_POLICY = loadEdgeFunctionAuthPolicy(EDGE_FUNCTION_AUTH_POLICY_PATH);
const SERVICE_ROLE_BOUNDARY_POLICY_PATH = join(
  ROOT_DIR,
  'docs/09-reference/governance/security/SERVICE_ROLE_BOUNDARY_POLICY.json',
);
const SERVICE_ROLE_BOUNDARY_POLICY = loadServiceRoleBoundaryPolicy(SERVICE_ROLE_BOUNDARY_POLICY_PATH);
const SUPABASE_CONFIG_PATH = join(ROOT_DIR, 'supabase/config.toml');
const EDGE_FUNCTIONS_DIR = join(ROOT_DIR, 'supabase/functions');
const VERIFIED_JWT_HELPER_RELATIVE_PATH =
  'supabase/functions/_shared/verifiedJwt.ts';
const VERIFIED_JWT_HELPER_PATH = join(
  ROOT_DIR,
  VERIFIED_JWT_HELPER_RELATIVE_PATH,
);
const EDGE_FUNCTION_SERVICE_ROLE_PATTERN =
  /SUPABASE_SERVICE_ROLE_KEY|SERVICE_ROLE|getSupabaseAdminClient/g;
const EDGE_FUNCTION_NO_JWT_ALLOWLIST = new Set(Object.keys(EDGE_FUNCTION_AUTH_POLICY.noJwtAllowlist));
const VERIFICATION_DOCUMENTS_MIGRATION =
  'supabase/migrations/20260604143000_private_verification_documents_storage.sql';

function toPosix(p) {
  return p.replace(/\\/g, '/');
}

function isPlaceholderEnvValue(value) {
  const normalized = value.trim().replace(/^['"]|['"]$/g, '');
  if (!normalized) return true;
  if (/^(placeholder|example|your_|sua_|seu_|change-me|changeme|xxx|fake|mock|demo|test|\[)/i.test(normalized)) {
    return true;
  }
  if (normalized.includes('process.env.')) return true;
  return false;
}

function shouldExclude(filePath, excludePatterns) {
  return excludePatterns.some((pattern) => {
    if (pattern.endsWith('/')) return filePath.startsWith(pattern);
    if (pattern.startsWith('.')) return filePath.endsWith(pattern);
    return filePath === pattern;
  });
}

function shouldScan(filePath) {
  const normalized = toPosix(filePath);
  const hasPrefix = SCAN_PREFIXES.some((prefix) => normalized.startsWith(prefix));
  if (!hasPrefix) return false;

  const base = normalized.split('/').pop();
  if (base.startsWith('.env')) return true;
  return SCAN_EXTENSIONS.has(extname(normalized));
}

function listTrackedFiles() {
  const files = [];
  const ignoredDirectories = new Set([
    '.git',
    'node_modules',
    'dist',
    'coverage',
    'playwright-report',
    'test-results',
  ]);

  function isMissingPathError(error) {
    return error instanceof Error && 'code' in error && error.code === 'ENOENT';
  }

  function walk(relativeDir) {
    const absoluteDir = join(ROOT_DIR, relativeDir);
    let entries;
    try {
      entries = readdirSync(absoluteDir);
    } catch (error) {
      if (isMissingPathError(error)) return;
      throw error;
    }

    for (const entry of entries) {
      if (ignoredDirectories.has(entry)) continue;

      const nextRelative = relativeDir ? `${relativeDir}/${entry}` : entry;
      const nextAbsolute = join(ROOT_DIR, nextRelative);
      let stats;
      try {
        stats = statSync(nextAbsolute);
      } catch (error) {
        if (isMissingPathError(error)) continue;
        throw error;
      }

      if (stats.isDirectory()) {
        walk(nextRelative);
        continue;
      }

      if (stats.isFile()) {
        files.push(toPosix(nextRelative));
      }
    }
  }

  walk('');
  return files;
}

function validateEnvironment() {
  const issues = [];

  const localEnvPath = join(ROOT_DIR, '.env.local');
  if (!existsSync(localEnvPath)) {
    issues.push({
      severity: 'AVISO',
      message: '.env.local nao encontrado - crie a partir de .env.local.example',
    });
  }

  const envPath = join(ROOT_DIR, '.env');
  if (existsSync(envPath)) {
    const envContent = readFileSync(envPath, 'utf-8');

    if (envContent.includes('VITE_SUPABASE_SERVICE_ROLE_KEY=')) {
      issues.push({
        severity: 'CRITICO',
        message: '.env contem VITE_SUPABASE_SERVICE_ROLE_KEY - isso expoe chave sensivel no frontend',
      });
    }

    if (
      envContent.includes('E2E_USER_PASSWORD=') &&
      !envContent.includes('E2E_USER_PASSWORD="[') &&
      !envContent.includes('# E2E Test Credentials (MOVIDO')
    ) {
      issues.push({
        severity: 'CRITICO',
        message: '.env contem credenciais de teste - mova para .env.local',
      });
    }
  }

  for (const envFile of VERSIONABLE_ENV_FILES) {
    const filePath = join(ROOT_DIR, envFile);
    if (!existsSync(filePath)) continue;

    const envContent = readFileSync(filePath, 'utf-8');
    for (const rawLine of envContent.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;

      const match = line.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
      if (!match) continue;

      const [, name, value] = match;
      if (!SENSITIVE_ENV_NAME_PATTERN.test(name)) continue;
      if (isPlaceholderEnvValue(value)) continue;

      issues.push({
        severity: 'CRITICO',
        message: `${envFile} contem valor real em variavel sensivel (${name}) - mova para .env.local ou secrets do provedor`,
      });
    }
  }

  return issues;
}

function scanContent(relativePath, content, check) {
  if (shouldExclude(relativePath, check.exclude)) return [];
  const issues = [];
  for (const pattern of check.patterns) {
    const matches = content.match(pattern);
    if (matches?.length) {
      issues.push({
        severity: check.severity,
        check: check.name,
        file: relativePath,
        matches: matches.length,
      });
    }
  }
  return issues;
}

function scanFile(relativePath, check) {
  if (shouldExclude(relativePath, check.exclude)) return [];
  try {
    const content = readFileSync(join(ROOT_DIR, relativePath), 'utf-8');
    return scanContent(relativePath, content, check);
  } catch (error) {
    // Erro de leitura nao e arquivo limpo: fail-closed.
    return [
      {
        severity: 'CRITICO',
        check: 'Arquivo nao auditavel',
        file: relativePath,
        message: `Falha ao ler arquivo do scan de seguranca: ${error instanceof Error ? error.message : String(error)}`,
      },
    ];
  }
}

function listEdgeFunctionNames() {
  if (!existsSync(EDGE_FUNCTIONS_DIR)) return [];

  return readdirSync(EDGE_FUNCTIONS_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('_'))
    .map((entry) => entry.name);
}

function validateVerifiedJwtHelper() {
  const issues = [];
  const helperRequired = Object.values(
    EDGE_FUNCTION_AUTH_POLICY.serviceRoleAllowlist,
  ).some((classification) =>
    classification.requiredPatterns.some((pattern) =>
      pattern.includes('verifyAuthenticatedSubject'),
    ),
  );

  if (!helperRequired) return issues;

  if (!existsSync(VERIFIED_JWT_HELPER_PATH)) {
    return [
      {
        severity: 'CRITICO',
        check: 'Helper JWT verificado ausente',
        file: VERIFIED_JWT_HELPER_RELATIVE_PATH,
        message:
          'A politica Edge exige verifyAuthenticatedSubject, mas o helper canonico nao existe',
      },
    ];
  }

  const content = readFileSync(VERIFIED_JWT_HELPER_PATH, 'utf-8');
  const requiredControls = [
    {
      pattern: /auth\.getClaims\s*\(\s*token\s*\)/,
      message: 'helper JWT deve verificar assinatura/expiracao via auth.getClaims(token)',
    },
    {
      pattern: /data\.claims\.role\s*!==\s*["']authenticated["']/,
      message: 'helper JWT deve restringir role a authenticated',
    },
    {
      pattern: /hasAuthenticatedAudience\s*\(\s*data\.claims\.aud\s*\)/,
      message: 'helper JWT deve validar audience authenticated',
    },
    {
      pattern: /(?:UUID_PATTERN\.test|isValidUUID)\s*\(\s*subject\s*\)/,
      message: 'helper JWT deve validar o formato do subject',
    },
  ];

  for (const control of requiredControls) {
    if (control.pattern.test(content)) continue;
    issues.push({
      severity: 'CRITICO',
      check: 'Helper JWT verificado incompleto',
      file: VERIFIED_JWT_HELPER_RELATIVE_PATH,
      message: control.message,
    });
  }

  if (/auth\.getSession\s*\(/.test(content)) {
    issues.push({
      severity: 'CRITICO',
      check: 'Helper JWT usa sessao local como autoridade',
      file: VERIFIED_JWT_HELPER_RELATIVE_PATH,
      message:
        'verifyAuthenticatedSubject nao pode usar auth.getSession() para autorizacao',
    });
  }

  return issues;
}

function validateEdgeFunctionServiceRoleGuards() {
  const serviceRoleFunctionContents = new Map();
  const implementedFunctionNames = listEdgeFunctionNames();

  for (const functionName of implementedFunctionNames) {
    const indexPath = join(EDGE_FUNCTIONS_DIR, functionName, 'index.ts');
    if (!existsSync(indexPath)) continue;

    const content = readFileSync(indexPath, 'utf-8');
    if (!EDGE_FUNCTION_SERVICE_ROLE_PATTERN.test(content)) continue;
    EDGE_FUNCTION_SERVICE_ROLE_PATTERN.lastIndex = 0;
    serviceRoleFunctionContents.set(functionName, content);
  }

  return validateEdgeFunctionServiceRoleCoverage({
    authPolicy: EDGE_FUNCTION_AUTH_POLICY,
    implementedFunctionNames,
    serviceRoleFunctionContents,
    fileForFunction: (functionName) => toPosix(`supabase/functions/${functionName}/index.ts`),
  });
}

function validateEdgeFunctionAuthConfig() {
  const issues = [];
  const relativeConfigPath = 'supabase/config.toml';

  if (!existsSync(SUPABASE_CONFIG_PATH)) {
    issues.push({
      severity: 'CRITICO',
      check: 'Config Supabase ausente',
      file: relativeConfigPath,
      message: 'supabase/config.toml e obrigatorio para auditar verify_jwt das Edge Functions',
    });
    return issues;
  }

  const configContent = readFileSync(SUPABASE_CONFIG_PATH, 'utf-8');
  const implementedFunctionNames = listEdgeFunctionNames();
  const { issues: contractIssues } = validateEdgeFunctionAuthConfigContract({
    authPolicy: EDGE_FUNCTION_AUTH_POLICY,
    configContent,
    configFile: relativeConfigPath,
    implementedFunctionNames,
  });
  issues.push(...contractIssues);

  const implementedFunctionNameSet = new Set(implementedFunctionNames);
  for (const functionName of EDGE_FUNCTION_NO_JWT_ALLOWLIST) {
    const relativeFunctionPath = toPosix(`supabase/functions/${functionName}/index.ts`);
    const absoluteFunctionPath = join(ROOT_DIR, relativeFunctionPath);

    if (!implementedFunctionNameSet.has(functionName)) {
      continue;
    }

    if (!existsSync(absoluteFunctionPath)) {
      issues.push({
        severity: 'CRITICO',
        check: 'Edge Function sem JWT sem implementacao auditavel',
        file: relativeFunctionPath,
        message: `${functionName} esta na allowlist sem JWT, mas index.ts nao foi encontrado`,
      });
      continue;
    }

    const content = readFileSync(absoluteFunctionPath, 'utf-8');
    const policy = EDGE_FUNCTION_AUTH_POLICY.noJwtAllowlist[functionName];
    issues.push(...validateNoJwtEdgeFunctionControls(functionName, policy, content, relativeFunctionPath));
  }

  return issues;
}

function validateTurnstileProductionContract() {
  const issues = [];
  const packageJson = JSON.parse(readFileSync(join(ROOT_DIR, 'package.json'), 'utf-8'));
  const buildScript = packageJson.scripts?.['build:vercel'] ?? '';
  const validatorScript = packageJson.scripts?.['validate:turnstile:production'] ?? '';
  const deployVerifier = readFileSync(join(ROOT_DIR, 'tools/release/verify-deploy-ready.mjs'), 'utf-8');
  const productionValidator = readFileSync(
    join(ROOT_DIR, 'tools/security/validate-turnstile-production-config.mjs'),
    'utf-8',
  );
  const registrationService = readFileSync(
    join(ROOT_DIR, 'src/core/routing/services/CommunityInterestRegistrationService.ts'),
    'utf-8',
  );
  const registrationBroker = readFileSync(
    join(ROOT_DIR, 'supabase/functions/register-community-interest/index.ts'),
    'utf-8',
  );

  const checks = [
    {
      ok: buildScript.includes('npm run validate:turnstile:production'),
      file: 'package.json',
      message: 'build:vercel nao exige validate:turnstile:production',
    },
    {
      ok: validatorScript.includes('validate-turnstile-production-config.mjs'),
      file: 'package.json',
      message: 'script validate:turnstile:production ausente ou incorreto',
    },
    {
      ok:
        productionValidator.includes("VERCEL_ENV") &&
        productionValidator.includes('VITE_TURNSTILE_SITE_KEY') &&
        productionValidator.includes('LOCAL_FAILURE'),
      file: 'tools/security/validate-turnstile-production-config.mjs',
      message: 'validator de producao nao bloqueia site key Turnstile ausente ou invalida',
    },
    {
      ok: deployVerifier.includes("'VITE_TURNSTILE_SITE_KEY'"),
      file: 'tools/release/verify-deploy-ready.mjs',
      message: 'inventario de deploy nao declara VITE_TURNSTILE_SITE_KEY obrigatoria',
    },
    {
      ok:
        registrationService.includes('functions.invoke("register-community-interest"') &&
        !registrationService.includes('.from("community_interest_registrations")') &&
        !registrationService.includes('verify-turnstile-token'),
      file: 'src/core/routing/services/CommunityInterestRegistrationService.ts',
      message: 'frontend nao delega o registro exclusivamente ao broker autoritativo',
    },
    {
      ok:
        registrationBroker.includes('executeCommunityInterestRegistration') &&
        registrationBroker.includes('verifyTurnstileToken') &&
        registrationBroker.includes('getSupabaseAdminClient') &&
        registrationBroker.includes('rateLimitMiddleware'),
      file: 'supabase/functions/register-community-interest/index.ts',
      message: 'broker de registro nao aplica a fronteira autoritativa antiabuso',
    },
  ];

  for (const envTemplate of ['.env.example', '.env.local.example']) {
    const content = readFileSync(join(ROOT_DIR, envTemplate), 'utf-8');
    checks.push(
      {
        ok: /^VITE_TURNSTILE_SITE_KEY=/m.test(content),
        file: envTemplate,
        message: `${envTemplate} nao declara VITE_TURNSTILE_SITE_KEY`,
      },
      {
        ok: /^TURNSTILE_SECRET_KEY=/m.test(content),
        file: envTemplate,
        message: `${envTemplate} nao declara TURNSTILE_SECRET_KEY`,
      },
    );
  }

  for (const check of checks) {
    if (check.ok) continue;
    issues.push({
      severity: 'CRITICO',
      check: 'Contrato Turnstile de producao invalido',
      file: check.file,
      message: check.message,
    });
  }

  return issues;
}

function validateServiceRoleBoundary() {
  const files = listTrackedFiles()
    .filter(shouldScanServiceRoleBoundaryFile)
    .map((relativePath) => ({
      path: relativePath,
      content: readFileSync(join(ROOT_DIR, relativePath), 'utf-8'),
    }));

  return validateServiceRoleBoundaryFiles({
    files,
    policy: SERVICE_ROLE_BOUNDARY_POLICY,
  });
}

function validateSupabaseAccessBoundary() {
  const files = listTrackedFiles()
    .filter(shouldScanSupabaseAccessBoundaryFile)
    .map((relativePath) => ({
      path: relativePath,
      content: readFileSync(join(ROOT_DIR, relativePath), 'utf-8'),
    }));

  return validateSupabaseAccessBoundaryFiles(files);
}

function validateEdgeFunctionBrokerBoundary() {
  const files = listTrackedFiles()
    .filter(shouldScanEdgeFunctionBrokerBoundaryFile)
    .map((relativePath) => ({
      path: relativePath,
      content: readFileSync(join(ROOT_DIR, relativePath), 'utf-8'),
    }));

  return validateEdgeFunctionBrokerBoundaryFiles(files);
}

function validatePrivateVerificationDocuments() {
  const issues = [];
  const mediaServicePath = 'src/core/media/services/MediaService.ts';
  const mediaServiceAbsolutePath = join(ROOT_DIR, mediaServicePath);

  if (!existsSync(mediaServiceAbsolutePath)) {
    issues.push({
      severity: 'CRITICO',
      check: 'Bucket privado de documentos de verificacao',
      file: mediaServicePath,
      message: 'MediaService.ts nao encontrado para validar documentos de verificacao',
    });
    return issues;
  }

  const mediaService = readFileSync(mediaServiceAbsolutePath, 'utf-8');
  if (/\.from\(\s*['"]verification-documents['"]\s*\)[\s\S]{0,200}\.getPublicUrl\s*\(/.test(mediaService)) {
    issues.push({
      severity: 'CRITICO',
      check: 'Documento de verificacao exposto por URL publica',
      file: mediaServicePath,
      message: 'verification-documents nao deve usar getPublicUrl; use referencia storage:// ou signed URL controlada',
    });
  }

  if (!mediaService.includes('storage://verification-documents/')) {
    issues.push({
      severity: 'CRITICO',
      check: 'Documento de verificacao sem referencia privada',
      file: mediaServicePath,
      message: 'MediaService deve retornar storage://verification-documents/<path> para documentos privados',
    });
  }

  const migrationPath = join(ROOT_DIR, VERIFICATION_DOCUMENTS_MIGRATION);
  if (!existsSync(migrationPath)) {
    issues.push({
      severity: 'CRITICO',
      check: 'Migracao do bucket privado ausente',
      file: VERIFICATION_DOCUMENTS_MIGRATION,
      message: 'Crie a migracao do bucket privado verification-documents com RLS',
    });
    return issues;
  }

  const migration = readFileSync(migrationPath, 'utf-8');
  const migrationChecks = [
    {
      ok: /['"]verification-documents['"]/.test(migration),
      message: 'Migracao nao declara o bucket verification-documents',
    },
    {
      ok: /\bpublic\s*=\s*false\b/i.test(migration) || /,\s*false\s*,/.test(migration),
      message: 'Bucket verification-documents deve ser privado (public = false)',
    },
    {
      ok: /allowed_mime_types[\s\S]*application\/pdf[\s\S]*image\/jpeg[\s\S]*image\/png/i.test(migration),
      message: 'Bucket verification-documents deve limitar MIME types a PDF/JPEG/PNG',
    },
    {
      ok: /CREATE\s+POLICY/i.test(migration) && /storage\.objects/i.test(migration),
      message: 'Migracao deve criar politicas RLS em storage.objects',
    },
    {
      ok: /public\.profiles/i.test(migration) && /p\.user_id\s*=\s*auth\.uid\(\)/i.test(migration),
      message: 'Politicas devem validar ownership via public.profiles.user_id = auth.uid()',
    },
    {
      ok: /public\.is_admin_from_roles\s*\(\s*auth\.uid\(\)\s*\)/i.test(migration),
      message: 'Politica de leitura deve permitir auditoria/admin via is_admin_from_roles(auth.uid())',
    },
  ];

  for (const check of migrationChecks) {
    if (check.ok) continue;
    issues.push({
      severity: 'CRITICO',
      check: 'Migracao do bucket privado invalida',
      file: VERIFICATION_DOCUMENTS_MIGRATION,
      message: check.message,
    });
  }

  return issues;
}

function main() {
  console.log('SECURITY VALIDATION\n');

  const allIssues = [];

  console.log('1) Validando ambiente...');
  const envIssues = validateEnvironment();
  allIssues.push(...envIssues);
  console.log(envIssues.length === 0 ? '   OK\n' : `   ${envIssues.length} problema(s)\n`);

  console.log('2) Escaneando arquivos de risco...');
  const trackedFiles = listTrackedFiles().filter(shouldScan);
  const scanIssues = [];

  for (const file of trackedFiles) {
    for (const check of CHECKS) {
      const issues = scanFile(file, check);
      scanIssues.push(...issues);
    }
  }

  allIssues.push(...scanIssues);
  console.log(scanIssues.length === 0 ? '   Nenhum problema\n' : `   ${scanIssues.length} problema(s)\n`);

  console.log('3) Validando service_role em Edge Functions...');
  const edgeFunctionIssues = [
    ...validateVerifiedJwtHelper(),
    ...validateEdgeFunctionServiceRoleGuards(),
  ];
  allIssues.push(...edgeFunctionIssues);
  console.log(edgeFunctionIssues.length === 0 ? '   OK\n' : `   ${edgeFunctionIssues.length} problema(s)\n`);

  console.log('4) Validando verify_jwt em Edge Functions...');
  const edgeFunctionAuthIssues = validateEdgeFunctionAuthConfig();
  allIssues.push(...edgeFunctionAuthIssues);
  console.log(edgeFunctionAuthIssues.length === 0 ? '   OK\n' : `   ${edgeFunctionAuthIssues.length} problema(s)\n`);

  console.log('5) Validando contrato Turnstile de producao...');
  const turnstileIssues = validateTurnstileProductionContract();
  allIssues.push(...turnstileIssues);
  console.log(turnstileIssues.length === 0 ? '   OK\n' : `   ${turnstileIssues.length} problema(s)\n`);

  console.log('6) Validando fronteira Supabase runtime...');
  const serviceRoleBoundaryIssues = validateServiceRoleBoundary();
  allIssues.push(...serviceRoleBoundaryIssues);
  console.log(serviceRoleBoundaryIssues.length === 0 ? '   OK\n' : `   ${serviceRoleBoundaryIssues.length} problema(s)\n`);

  console.log('7) Validando fronteira Supabase na UI...');
  const supabaseAccessBoundaryIssues = validateSupabaseAccessBoundary();
  allIssues.push(...supabaseAccessBoundaryIssues);
  console.log(supabaseAccessBoundaryIssues.length === 0 ? '   OK\n' : `   ${supabaseAccessBoundaryIssues.length} problema(s)\n`);

  console.log('8) Validando broker Edge Function canonico...');
  const edgeFunctionBrokerBoundaryIssues = validateEdgeFunctionBrokerBoundary();
  allIssues.push(...edgeFunctionBrokerBoundaryIssues);
  console.log(edgeFunctionBrokerBoundaryIssues.length === 0 ? '   OK\n' : `   ${edgeFunctionBrokerBoundaryIssues.length} problema(s)\n`);

  console.log('9) Validando documentos privados de verificacao...');
  const verificationDocumentIssues = validatePrivateVerificationDocuments();
  allIssues.push(...verificationDocumentIssues);
  console.log(verificationDocumentIssues.length === 0 ? '   OK\n' : `   ${verificationDocumentIssues.length} problema(s)\n`);

  const critical = allIssues.filter((issue) => issue.severity === 'CRITICO');
  const high = allIssues.filter((issue) => issue.severity === 'ALTO');
  const warnings = allIssues.filter((issue) => issue.severity === 'AVISO');

  if (critical.length > 0) {
    console.log('CRITICO:');
    for (const issue of critical) {
      console.log(`- ${issue.check || issue.message}`);
      if (issue.message && issue.check) console.log(`  detalhe: ${issue.message}`);
      if (issue.file) console.log(`  arquivo: ${issue.file}`);
      if (issue.matches) console.log(`  ocorrencias: ${issue.matches}`);
    }
    console.log('');
  }

  if (high.length > 0) {
    console.log('ALTO:');
    for (const issue of high) {
      console.log(`- ${issue.check || issue.message}`);
      if (issue.file) console.log(`  arquivo: ${issue.file}`);
      if (issue.matches) console.log(`  ocorrencias: ${issue.matches}`);
    }
    console.log('');
  }

  if (warnings.length > 0) {
    console.log('AVISO:');
    for (const issue of warnings) {
      console.log(`- ${issue.message}`);
    }
    console.log('');
  }

  if (critical.length > 0 || high.length > 0) {
    console.log('VALIDACAO FALHOU');
    process.exit(1);
  }

  if (warnings.length > 0) {
    console.log('VALIDACAO PASSOU COM AVISOS');
    process.exit(0);
  }

  console.log('VALIDACAO PASSOU');
  process.exit(0);
}

if (process.argv[1] === __filename) main();

export { CHECKS, scanContent, scanFile, shouldExclude, shouldScan };
