#!/usr/bin/env tsx

import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { join, relative } from "node:path";

type Violation = {
  file: string;
  line: number;
  rule: string;
  snippet: string;
};

const ROOT = process.cwd();
const SRC_DIR = join(ROOT, "src");
const FUNCTIONS_DIR = join(ROOT, "supabase", "functions");
const TS_FILE = /\.(?:ts|tsx|mts|cts|js|jsx|mjs|cjs)$/;

const MEDIA_SERVICE = "src/core/media/services/MediaService.ts";
const STORAGE_BUCKETS = "src/core/media/config/storageBuckets.ts";
const SAFETY_SERVICE = "src/core/safety/services/SafetyService.ts";
const SAFETY_EVIDENCE_SERVICE =
  "src/core/safety/services/SafetyEvidenceService.ts";

const ALLOW_DIRECT_STORAGE = new Set([
  MEDIA_SERVICE,
]);

const ALLOW_OPTIMIZE_IMAGE = new Set([
  "src/shared/utils/imageOptimizer.ts",
  MEDIA_SERVICE,
]);

// Explicit backend operation owners. User-originated canonical image uploads go
// through media-assets; the other entries generate/remove server-owned objects.
const BACKEND_STORAGE_GATEWAYS = new Map<string, readonly string[]>([
  [
    "supabase/functions/media-assets/index.ts",
    [
      'const MEDIA_ASSET_BUCKET = "media-assets"',
      ".storage",
      ".upload(",
      '"reserve_media_asset_upload"',
      '"activate_media_asset_upload"',
      '"fail_media_asset_upload"',
    ],
  ],
  [
    "supabase/functions/media-assets-cleanup/index.ts",
    [
      'const MEDIA_ASSET_BUCKET = "media-assets"',
      ".storage",
      ".remove(",
      '"list_media_asset_orphans"',
      '"mark_media_assets_deleted"',
    ],
  ],
  [
    "supabase/functions/ai-image/index.ts",
    [
      'admin.storage.from("ai-images").upload(',
      'const path = `${user.id}/',
      'from("ai_image_generations")',
    ],
  ],
  [
    "supabase/functions/tryon-generate/index.ts",
    [
      'admin.storage.from("tryon").upload(',
      "gen.user_id !== user.id",
      "assertTryOnProductImageUrl(gen.product_image_url, user.id)",
    ],
  ],
  [
    "supabase/functions/driver-document-upload/index.ts",
    [
      'const VERIFICATION_DOCUMENTS_BUCKET = "verification-documents"',
      ".storage",
      ".upload(",
      '.eq("user_id", authData.user.id)',
      "`${profileId}/${documentKind}_${crypto.randomUUID()}",
      ".remove(",
    ],
  ],
]);

// Explicit read-only operational observers. These are not Storage object owners:
// they may inspect fixed bucket metadata for health/diagnostic purposes only and
// must remain incapable of reading user objects or mutating Storage.
const BACKEND_STORAGE_READERS = new Map<string, readonly string[]>([
  [
    "supabase/functions/health-check/index.ts",
    [
      "requireAdmin(req)",
      "supabase.storage.getBucket('media-assets')",
      "canonicalBucketExists",
    ],
  ],
]);

const BACKEND_STORAGE_READER_FORBIDDEN_OPERATIONS = [
  ".upload(",
  ".remove(",
  ".update(",
  ".move(",
  ".copy(",
  ".list(",
  ".download(",
  ".createSignedUrl(",
  ".createSignedUrls(",
  ".createSignedUploadUrl(",
] as const;

function normalize(file: string): string {
  return relative(ROOT, file).replace(/\\/g, "/");
}

function walk(
  dir: string,
  out: string[],
  violations: Violation[],
  label: string,
  visited = new Set<string>(),
): void {
  if (!existsSync(dir)) {
    violations.push(
      makeViolation(label, "Diretório obrigatório ausente", dir),
    );
    return;
  }
  let real: string;
  try {
    real = realpathSync(dir);
  } catch {
    violations.push(makeViolation(label, "Diretório ilegível", dir));
    return;
  }
  if (visited.has(real)) return;
  visited.add(real);
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    // statSync segue symlink: link quebrado/ilegível lança e reprova
    // (fail-closed) em vez de sumir da varredura. Diretórios ocultos
    // também são varridos: código importável não pode se esconder neles.
    const stat = statSync(full);
    if (stat.isDirectory()) {
      if (entry === "node_modules" || entry === "dist" || entry === ".git") continue;
      walk(full, out, violations, label, visited);
      continue;
    }
    if (TS_FILE.test(entry)) out.push(full);
  }
}

// Remove comentários preservando strings/templates, comprimento e quebras
// de linha. Token obrigatório/forbidden só conta em código: comentário não
// satisfaz contrato nem dispara falso positivo.
function stripComments(content: string): string {
  const out = content.split("");
  let i = 0;
  while (i < content.length) {
    const ch = content[i];
    const next = content[i + 1] ?? "";
    if (ch === "/" && next === "/") {
      while (i < content.length && content[i] !== "\n") out[i++] = " ";
    } else if (ch === "/" && next === "*") {
      out[i++] = " ";
      out[i++] = " ";
      while (i < content.length && !(content[i] === "*" && content[i + 1] === "/")) {
        if (content[i] !== "\n") out[i] = " ";
        i += 1;
      }
      if (i < content.length) {
        out[i++] = " ";
        out[i++] = " ";
      }
    } else if (ch === '"' || ch === "'" || ch === "`") {
      i += 1;
      while (i < content.length && content[i] !== ch) {
        if (content[i] === "\\") i += 1;
        i += 1;
      }
      i += 1;
    } else {
      i += 1;
    }
  }
  return out.join("");
}

// Apaga o conteúdo de strings/templates (preservando comprimento/linhas)
// para detecção de acesso a membro/chamada sem falso positivo de texto.
function blankStrings(content: string): string {
  const out = content.split("");
  let i = 0;
  while (i < content.length) {
    const ch = content[i];
    if (ch === '"' || ch === "'" || ch === "`") {
      out[i++] = " ";
      while (i < content.length && content[i] !== ch) {
        if (content[i] === "\\") {
          out[i++] = " ";
          if (i < content.length && content[i] !== "\n") out[i] = " ";
          i += 1;
          continue;
        }
        if (content[i] !== "\n") out[i] = " ";
        i += 1;
      }
      if (i < content.length) out[i++] = " ";
    } else {
      i += 1;
    }
  }
  return out.join("");
}

function lineAt(content: string, index: number): number {
  return content.slice(0, index).split("\n").length;
}

// Acesso ao Storage do supabase-js em qualquer grafia: `.storage`,
// `?.storage`, `["storage"]`, `['stor' + 'age']` e destructuring
// `const { storage } = client`. `navigator.storage` (StorageManager do
// browser) não é Storage do Supabase e fica fora.
type PreparedSource = { code: string; withStrings: string };

function prepareSource(content: string): PreparedSource {
  const withStrings = stripComments(content);
  return { code: blankStrings(withStrings), withStrings };
}

function findStorageAccess(prepared: PreparedSource): number[] {
  const { code, withStrings } = prepared;
  const hits: number[] = [];

  for (const match of code.matchAll(/(?:\?\s*)?\.\s*storage\b/g)) {
    // `\.storage` é texto de regex literal (ex.: sweep de tabelas), não acesso.
    if (code[match.index - 1] === "\\") continue;
    const before = code.slice(Math.max(0, match.index - 40), match.index);
    if (/\bnavigator\s*$/.test(before)) continue;
    hits.push(match.index);
  }
  for (const match of withStrings.matchAll(
    /\[\s*(["'`])storage\1\s*\]/g,
  )) {
    hits.push(match.index);
  }
  for (const match of withStrings.matchAll(
    /\[\s*(["'`])([A-Za-z]*)\1\s*\+\s*(["'`])([A-Za-z]*)\3\s*\]/g,
  )) {
    if (match[2] + match[4] === "storage") hits.push(match.index);
  }
  for (const match of code.matchAll(
    /\b(?:const|let|var)\s*\{[^}]*\bstorage\b[^}]*\}\s*=\s*([A-Za-z_$][\w$]*(?:\s*\.\s*[A-Za-z_$][\w$]*)?)/g,
  )) {
    if (/(?:^|\.)\s*navigator$/.test(match[1].replace(/\s+/g, ""))) continue;
    hits.push(match.index);
  }
  return hits.sort((a, b) => a - b);
}

// optimizeImage fora do SSOT em qualquer grafia: chamada direta (com
// espaço/optional-chain), membro/bracket de namespace e import com alias
// (`optimizeImage as opt`) — o import já é acoplamento ao otimizador.
function findOptimizeImageUse(prepared: PreparedSource): number[] {
  const { code, withStrings } = prepared;
  const hits: number[] = [];

  for (const match of code.matchAll(
    /\boptimizeImage\s*(?:\?\s*\.\s*)?\(/g,
  )) {
    hits.push(match.index);
  }
  for (const match of withStrings.matchAll(
    /\[\s*(["'`])optimizeImage\1\s*\]\s*(?:\?\s*\.\s*)?\(/g,
  )) {
    hits.push(match.index);
  }
  for (const match of withStrings.matchAll(
    /\bimport\s+(?:type\s+)?\{([^}]*)\}\s*from\s*["'][^"']*imageOptimizer["']/g,
  )) {
    if (/\boptimizeImage\b/.test(match[1])) hits.push(match.index);
  }
  return hits.sort((a, b) => a - b);
}

// Operação forbidden em qualquer grafia: `.upload(`, `.upload?.(`,
// `.upload (`, `["upload"](`, `["up" + "load"](`.
function findForbiddenOperation(
  prepared: PreparedSource,
  operation: string,
): number {
  const name = operation.replace(/^\./, "").replace(/\($/, "");
  const { code, withStrings } = prepared;
  const member = new RegExp(
    `\\.\\s*${name}\\b\\s*(?:\\?\\s*\\.\\s*)?\\(`,
  ).exec(code);
  if (member && code[member.index - 1] !== "\\") return member.index;
  const bracket = new RegExp(
    `\\[\\s*(["'\`])${name}\\1\\s*\\]\\s*(?:\\?\\s*\\.\\s*)?\\(`,
  ).exec(withStrings);
  if (bracket) return bracket.index;
  for (const match of withStrings.matchAll(
    /\[\s*(["'`])([A-Za-z]*)\1\s*\+\s*(["'`])([A-Za-z]*)\3\s*\]\s*(?:\?\s*\.\s*)?\(/g,
  )) {
    if (match[2] + match[4] === name) return match.index;
  }
  return -1;
}

function makeViolation(
  file: string,
  rule: string,
  snippet: string,
  line = 1,
): Violation {
  return { file, line, rule, snippet };
}

function lineFor(content: string, token: string): number {
  const index = content.indexOf(token);
  if (index < 0) return 1;
  return content.slice(0, index).split("\n").length;
}

function requireToken(
  file: string,
  content: string,
  token: string,
  rule: string,
  violations: Violation[],
): void {
  if (!stripComments(content).includes(token)) {
    violations.push(makeViolation(file, rule, `missing: ${token}`));
  }
}

function forbidToken(
  file: string,
  content: string,
  token: string,
  rule: string,
  violations: Violation[],
): void {
  const code = stripComments(content);
  if (code.includes(token)) {
    violations.push(makeViolation(file, rule, token, lineFor(code, token)));
  }
}

function scanSourceFile(file: string): Violation[] {
  const rel = normalize(file);
  const content = readFileSync(file, "utf8");
  const lines = content.split("\n");
  const violations: Violation[] = [];
  const prepared = prepareSource(content);

  if (!ALLOW_DIRECT_STORAGE.has(rel)) {
    for (const index of findStorageAccess(prepared)) {
      const line = lineAt(content, index);
      violations.push({
        file: rel,
        line,
        rule: "Uso direto de storage fora do MediaService",
        snippet: (lines[line - 1] ?? "").trim(),
      });
    }
  }

  if (!ALLOW_OPTIMIZE_IMAGE.has(rel)) {
    for (const index of findOptimizeImageUse(prepared)) {
      const line = lineAt(content, index);
      violations.push({
        file: rel,
        line,
        rule: "Otimização de imagem fora do SSOT",
        snippet: (lines[line - 1] ?? "").trim(),
      });
    }
  }

  return violations;
}

// Backend Storage access é o acesso à propriedade do client supabase-js em
// qualquer grafia (findStorageAccess). `.storageTimeoutMs` em
// _shared/supabaseFetch.ts não casa: exige fronteira de palavra após
// `storage`, e comentário/string não contam.

function validateBackendStorage(files: string[], violations: Violation[]): void {
  const seenGateways = new Set<string>();
  const seenReaders = new Set<string>();

  for (const file of files) {
    const rel = normalize(file);
    const content = readFileSync(file, "utf8");
    const prepared = prepareSource(content);
    const storageHits = findStorageAccess(prepared);
    if (storageHits.length === 0) continue;

    const gatewayTokens = BACKEND_STORAGE_GATEWAYS.get(rel);
    if (gatewayTokens) {
      seenGateways.add(rel);
      for (const token of gatewayTokens) {
        requireToken(
          rel,
          content,
          token,
          "Gateway backend perdeu sua fronteira de operação/ownership",
          violations,
        );
      }
      continue;
    }

    const readerTokens = BACKEND_STORAGE_READERS.get(rel);
    if (readerTokens) {
      seenReaders.add(rel);
      for (const token of readerTokens) {
        requireToken(
          rel,
          content,
          token,
          "Leitor backend de Storage perdeu sua fronteira metadata-only/admin",
          violations,
        );
      }
      for (const token of BACKEND_STORAGE_READER_FORBIDDEN_OPERATIONS) {
        const index = findForbiddenOperation(prepared, token);
        if (index >= 0) {
          violations.push(
            makeViolation(
              rel,
              "Leitor backend de Storage não pode adquirir acesso a objetos ou capacidade de mutação",
              token,
              lineAt(content, index),
            ),
          );
        }
      }
      continue;
    }

    violations.push(
      makeViolation(
        rel,
        "Uso backend de Storage não classificado",
        "Edge Functions novas devem ser explicitamente classificadas como owner de operação ou leitor metadata-only no Upload SSOT",
        lineAt(content, storageHits[0]),
      ),
    );
  }

  for (const gateway of BACKEND_STORAGE_GATEWAYS.keys()) {
    if (!seenGateways.has(gateway)) {
      violations.push(
        makeViolation(
          gateway,
          "Allowlist backend stale ou gateway ausente",
          "Remova a entrada se o gateway deixou de usar Storage; não mantenha exceção ociosa",
        ),
      );
    }
  }

  for (const reader of BACKEND_STORAGE_READERS.keys()) {
    if (!seenReaders.has(reader)) {
      violations.push(
        makeViolation(
          reader,
          "Allowlist de leitor Storage stale ou reader ausente",
          "Remova a entrada se o observer deixou de usar Storage; não mantenha exceção ociosa",
        ),
      );
    }
  }
}

function validateOwnerContracts(violations: Violation[]): void {
  const bucketsPath = join(ROOT, STORAGE_BUCKETS);
  const mediaPath = join(ROOT, MEDIA_SERVICE);
  const safetyPath = join(ROOT, SAFETY_SERVICE);
  const evidencePath = join(ROOT, SAFETY_EVIDENCE_SERVICE);

  for (const [file, path] of [
    [STORAGE_BUCKETS, bucketsPath],
    [MEDIA_SERVICE, mediaPath],
    [SAFETY_SERVICE, safetyPath],
    [SAFETY_EVIDENCE_SERVICE, evidencePath],
  ] as const) {
    if (!existsSync(path)) {
      violations.push(makeViolation(file, "Owner obrigatório ausente", file));
    }
  }

  if (existsSync(bucketsPath)) {
    const content = stripComments(readFileSync(bucketsPath, "utf8"));
    const publicList = content.match(
      /export const PUBLIC_IMAGE_UPLOAD_BUCKETS = \[([\s\S]*?)\] as const;/,
    )?.[1] ?? "";
    const legacyList = content.match(
      /export const LEGACY_PUBLIC_IMAGE_BUCKETS = \[([\s\S]*?)\] as const;/,
    )?.[1] ?? "";

    if (!publicList.includes("MEDIA_STORAGE_BUCKETS.TRYON")) {
      violations.push(
        makeViolation(
          STORAGE_BUCKETS,
          "Try-On staging deve permanecer no único bucket público genérico gravável",
          "PUBLIC_IMAGE_UPLOAD_BUCKETS",
        ),
      );
    }
    for (const legacy of ["BUSINESS_IMAGES", "CLASSIFIED_IMAGES"]) {
      if (publicList.includes(`MEDIA_STORAGE_BUCKETS.${legacy}`)) {
        violations.push(
          makeViolation(
            STORAGE_BUCKETS,
            "Bucket legado voltou a ser writer runtime público",
            legacy,
          ),
        );
      }
      if (!legacyList.includes(`MEDIA_STORAGE_BUCKETS.${legacy}`)) {
        violations.push(
          makeViolation(
            STORAGE_BUCKETS,
            "Inventário de bucket legado ficou stale/incompleto",
            legacy,
          ),
        );
      }
    }
  }

  if (existsSync(mediaPath)) {
    const content = readFileSync(mediaPath, "utf8");
    requireToken(
      MEDIA_SERVICE,
      content,
      'supabase.functions.invoke("media-assets"',
      "Imagens públicas canônicas devem passar pelo broker media-assets",
      violations,
    );
    requireToken(
      MEDIA_SERVICE,
      content,
      "bucket: PublicImageUploadBucket;",
      "uploadToBucket deve aceitar somente o staging público explicitamente tipado",
      violations,
    );
    forbidToken(
      MEDIA_SERVICE,
      content,
      "PRIVATE_BUCKET_REQUIRES_PRIVATE_API",
      "Compatibilidade Safety dentro de uploadToBucket foi aposentada",
      violations,
    );
  }

  if (existsSync(safetyPath)) {
    const content = readFileSync(safetyPath, "utf8");
    for (const retired of ["uploadSafetyEvidence", "listIncidentEvidence", "safety_evidence"]) {
      forbidToken(
        SAFETY_SERVICE,
        content,
        retired,
        "SafetyService não pode recuperar a segunda autoridade de evidências",
        violations,
      );
    }
  }

  if (existsSync(evidencePath)) {
    const content = readFileSync(evidencePath, "utf8");
    for (const token of [
      "mediaService.uploadPrivateFile",
      "mediaService.removePrivateFiles",
      "mediaService.createPrivateSignedUrl",
      "const STORAGE_PREFIX = `storage://${BUCKET}/`;",
      "supabase.rpc('register_safety_evidence'",
    ]) {
      requireToken(
        SAFETY_EVIDENCE_SERVICE,
        content,
        token,
        "SafetyEvidenceService deve manter storage privado, compensação e URL assinada",
        violations,
      );
    }
    forbidToken(
      SAFETY_EVIDENCE_SERVICE,
      content,
      "getPublicUrl",
      "Evidência privada não pode produzir URL pública",
      violations,
    );
    forbidToken(
      SAFETY_EVIDENCE_SERVICE,
      content,
      ".from('safety_evidence').insert",
      "Registro de evidência não pode voltar a confiar em INSERT direto do browser",
      violations,
    );
  }
}

function main(): void {
  const sourceFiles: string[] = [];
  const functionFiles: string[] = [];
  const walkViolations: Violation[] = [];
  walk(SRC_DIR, sourceFiles, walkViolations, "src");
  walk(FUNCTIONS_DIR, functionFiles, walkViolations, "supabase/functions");
  if (sourceFiles.length === 0) {
    walkViolations.push(
      makeViolation("src", "Varredura vazia", "nenhum arquivo fonte encontrado"),
    );
  }
  if (functionFiles.length === 0) {
    walkViolations.push(
      makeViolation(
        "supabase/functions",
        "Varredura vazia",
        "nenhuma Edge Function encontrada",
      ),
    );
  }

  const violations = [
    ...walkViolations,
    ...sourceFiles.flatMap(scanSourceFile),
  ];
  validateBackendStorage(functionFiles, violations);
  validateOwnerContracts(violations);

  if (violations.length === 0) {
    console.log(
      "✅ Upload SSOT validado: media-assets governa imagens públicas canônicas; private storage passa pelo MediaService; Try-On é o único staging público genérico; gateways backend e observers metadata-only são explícitos.",
    );
    return;
  }

  console.error(`❌ Upload SSOT: ${violations.length} desvio(s) encontrado(s).`);
  for (const violation of violations) {
    console.error(`- ${violation.file}:${violation.line} | ${violation.rule}`);
    console.error(`  ${violation.snippet}`);
  }
  process.exit(1);
}

main();
