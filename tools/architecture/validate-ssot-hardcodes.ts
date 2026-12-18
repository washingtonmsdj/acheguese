/**
 * Detecta hardcodes que violam o SSOT do projeto.
 *
 * Limites puramente defensivos e locais podem ser registrados abaixo. O
 * registro e estrito por arquivo, nome e valor para impedir que uma excecao
 * esconda novos limites operacionais ou alteracoes sem revisao.
 *
 * Fail-closed: cobertura de `src/` e declarada por inteiro (scan ou
 * exclusao com rationale); diretorio/arquivo ausente ou ilegivel, item
 * novo nao classificado, registry obsoleto/divergente/duplicado e scan
 * vazio sao erro com exit 1 — nunca silencio verde.
 */

import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join, resolve } from "node:path";

export interface Violation {
  file: string;
  line: number;
  type: string;
  code: string;
  severity: "critical" | "high" | "medium";
}

export interface DefensiveLocalBound {
  file: string;
  constant: string;
  value: number;
  classification: "defensive-local-bound";
  scope: string;
  rationale: string;
}

export const DEFENSIVE_LOCAL_BOUNDS = [
  {
    file: "src/core/realtime/services/RealtimeService.ts",
    constant: "MAX_ACTIVE_SUBSCRIPTIONS",
    value: 32,
    classification: "defensive-local-bound",
    scope: "RealtimeService instance",
    rationale:
      "Bounds local channel fan-out and protects the browser runtime from leaked subscriptions.",
  },
  {
    file: "src/core/realtime/services/RealtimeService.ts",
    constant: "MAX_RECENT_EVENT_FINGERPRINTS",
    value: 256,
    classification: "defensive-local-bound",
    scope: "individual realtime subscription",
    rationale:
      "Bounds the in-memory duplicate-event fingerprint window for each subscription.",
  },
  {
    file: "src/core/posts/services/postFeedCursor.ts",
    constant: "MAX_CURSOR_LENGTH",
    value: 512,
    classification: "defensive-local-bound",
    scope: "single decoded feed cursor",
    rationale:
      "Rejects oversized untrusted cursor input before parsing and bounds local processing.",
  },
  {
    file: "src/app/pages/nordeste/useCart.ts",
    constant: "MAX_QTY",
    value: 20,
    classification: "defensive-local-bound",
    scope: "gastronomy cart line",
    rationale:
      "Caps quantity per cart line so a tampered stored cart cannot request absurd amounts.",
  },
  {
    file: "src/app/pages/nordeste/useCart.ts",
    constant: "MAX_CART_LINES",
    value: 100,
    classification: "defensive-local-bound",
    scope: "gastronomy cart",
    rationale: "Caps distinct cart lines held in local state/storage.",
  },
  {
    file: "src/app/pages/nordeste/useCart.ts",
    constant: "MAX_ID_LENGTH",
    value: 200,
    classification: "defensive-local-bound",
    scope: "gastronomy cart stored ids",
    rationale:
      "Rejects oversized untrusted ids from stored cart payloads before lookup.",
  },
  {
    file: "src/app/pages/nordeste/useCart.ts",
    constant: "MAX_PICK_GROUPS",
    value: 20,
    classification: "defensive-local-bound",
    scope: "gastronomy cart option groups",
    rationale: "Caps option groups accepted from a stored cart line.",
  },
  {
    file: "src/app/pages/nordeste/useCart.ts",
    constant: "MAX_PICK_IDS",
    value: 50,
    classification: "defensive-local-bound",
    scope: "gastronomy cart option picks",
    rationale: "Caps selected option ids accepted from a stored cart line.",
  },
  {
    file: "src/app/pages/nordeste/useCart.ts",
    constant: "MAX_STORED_SCAN",
    value: 500,
    classification: "defensive-local-bound",
    scope: "gastronomy cart storage scan",
    rationale:
      "Bounds entries scanned when rehydrating the cart from local storage.",
  },
  {
    file: "src/app/pages/nordeste/useCart.ts",
    constant: "MAX_CHANGE_CENTS",
    value: 10000000,
    classification: "defensive-local-bound",
    scope: "gastronomy cart totals",
    rationale: "Rejects implausible cart totals from tampered stored state.",
  },
  {
    file: "src/core/auth/services/HibpService.ts",
    constant: "MAX_RESPONSE_BYTES",
    value: 524288,
    classification: "defensive-local-bound",
    scope: "HIBP range response",
    rationale:
      "Caps the breach-check response body so a compromised provider cannot flood memory.",
  },
  {
    file: "src/core/classifieds/jobs/services/vagaSalary.ts",
    constant: "MAX_SALARIO_TEXTO_LENGTH",
    value: 120,
    classification: "defensive-local-bound",
    scope: "job salary text parsing",
    rationale: "Bounds free-text salary input before parsing.",
  },
  {
    file: "src/core/community-feed/components/imageDownload.ts",
    constant: "MAX_IMAGE_DOWNLOAD_BYTES",
    value: 10485760,
    classification: "defensive-local-bound",
    scope: "post image download",
    rationale:
      "Same media ceiling as the app; larger downloads are not post images.",
  },
  {
    file: "src/core/mobility/services/chatMessage.ts",
    constant: "MAX_CHAT_MESSAGE_LENGTH",
    value: 2000,
    classification: "defensive-local-bound",
    scope: "mobility chat message rows",
    rationale: "Bounds chat message length accepted from stored rows.",
  },
  {
    file: "src/core/notifications/utils/pushRetryAfter.ts",
    constant: "MAX_RETRY_AFTER_SECONDS",
    value: 43200,
    classification: "defensive-local-bound",
    scope: "push retry-after parsing",
    rationale: "Caps server retry-after so the countdown cannot lie for days.",
  },
  {
    file: "src/core/notifications/utils/retryDeadlineStorage.ts",
    constant: "MAX_DEADLINE_AHEAD_MS",
    value: 43200000,
    classification: "defensive-local-bound",
    scope: "push retry deadline storage",
    rationale: "Caps how far ahead a stored retry deadline may sit.",
  },
  {
    file: "src/core/mobility/delivery/order/OrderDraftService.ts",
    constant: "MAX_ORDER_ITEM_QUANTITY",
    value: 1000,
    classification: "defensive-local-bound",
    scope: "delivery order draft item",
    rationale:
      "Caps item quantity in a delivery order draft before pricing/persistence.",
  },
  {
    file: "src/shared/utils/boundedJsonFetch.ts",
    constant: "MAX_EXTERNAL_JSON_BYTES",
    value: 1048576,
    classification: "defensive-local-bound",
    scope: "external JSON response body",
    rationale:
      "Caps the streamed body of untrusted external JSON so a compromised provider cannot flood memory.",
  },
  {
    file: "src/shared/utils/sentryPathname.ts",
    constant: "MAX_SEGMENTS",
    value: 12,
    classification: "defensive-local-bound",
    scope: "sanitized Sentry pathname",
    rationale:
      "Bounds path segments inspected during pathname sanitization before telemetry.",
  },
  {
    file: "src/shared/utils/sentryPathname.ts",
    constant: "MAX_SEGMENT_LENGTH",
    value: 64,
    classification: "defensive-local-bound",
    scope: "sanitized Sentry pathname segment",
    rationale:
      "Treats overlong path segments as sensitive tokens during pathname sanitization.",
  },
  {
    file: "src/shared/utils/webVitals.ts",
    constant: "MAX_PENDING_REPORTS",
    value: 16,
    classification: "defensive-local-bound",
    scope: "queued web-vitals reports",
    rationale:
      "Bounds queued vitals reports held in memory before a reporter is registered.",
  },
  {
    file: "src/shared/utils/sqlSanitization.ts",
    constant: "MAX_SEARCH_TERMS",
    value: 8,
    classification: "defensive-local-bound",
    scope: "multi-term ILIKE .or() filter",
    rationale:
      "Caps distinct search terms expanded into PostgREST .or() clauses so the request URL stays bounded.",
  },
  {
    file: "src/shared/validation/passwordPolicy.ts",
    constant: "MIN_LENGTH",
    value: 12,
    classification: "defensive-local-bound",
    scope: "PASSWORD_POLICY canonical owner",
    rationale:
      "Single canonical password-policy owner in shared/validation; consumers read PASSWORD_POLICY.MIN_LENGTH instead of restating the floor.",
  },
] as const satisfies readonly DefensiveLocalBound[];

/**
 * Cobertura declarada e fail-closed: todo item de primeiro nivel de `src/`
 * precisa estar em HARDCODE_SCAN_DIRS, HARDCODE_SCAN_FILES ou
 * HARDCODE_DECLARED_EXCLUSIONS. Diretorio/arquivo declarado ausente ou
 * ilegivel, item novo nao classificado e scan vazio sao ERRO (exit 1),
 * nunca silencio verde.
 */
export const HARDCODE_SCAN_DIRS = [
  "src/app",
  "src/modules",
  "src/core",
  "src/integrations",
  "src/shared",
] as const;

export const HARDCODE_SCAN_FILES = [
  "src/main.tsx",
  "src/App.tsx",
  "src/vite-env.d.ts",
  "src/react-fetchpriority.d.ts",
] as const;

export const HARDCODE_DECLARED_EXCLUSIONS = [
  {
    path: "src/dev",
    rationale: "Previews somente de desenvolvimento, fora do runtime.",
  },
  {
    path: "src/assets",
    rationale: "Assets binarios (imagens), sem codigo executavel.",
  },
  {
    path: "src/styles",
    rationale: "CSS e declaracoes de estilo, sem logica de runtime.",
  },
  {
    path: "src/index.css",
    rationale: "Folha de estilo global, sem logica de runtime.",
  },
] as const;

const SCANNABLE_EXTENSIONS = [
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
  ".mts",
  ".cts",
] as const;

/**
 * Ignore preciso por segmento exato de caminho ou padrao exato de nome.
 * Substring nao ignora: `MockPricing.tsx`, `ExampleMenu.ts` ou
 * `src/core/mockery/` sao runtime e sao escaneados. Segmentos
 * constants/config/types sao os donos SSOT declarados; `dev` e a
 * convencao de codigo somente-desenvolvimento (guardado por DEV).
 */
const IGNORED_PATH_SEGMENTS = new Set([
  "node_modules",
  "dist",
  "build",
  "__tests__",
  "__mocks__",
  "__fixtures__",
  "fixtures",
  "mocks",
  "constants",
  "config",
  "types",
  "dev",
]);

function normalizePath(filePath: string): string {
  return filePath.replace(/\\/g, "/").replace(/^\.\//, "");
}

function normalizeSourcePath(filePath: string): string {
  const normalized = normalizePath(filePath);
  const sourceIndex = normalized.lastIndexOf("/src/");
  return sourceIndex >= 0 ? normalized.slice(sourceIndex + 1) : normalized;
}

export function isHardcodeScanIgnored(filePath: string): boolean {
  const segments = normalizePath(filePath).split("/").filter(Boolean);
  const basename = segments[segments.length - 1] ?? "";
  if (segments.some((segment) => IGNORED_PATH_SEGMENTS.has(segment))) {
    return true;
  }
  if (/\.(?:test|spec|stories)\.[^.]+$/.test(basename)) return true;
  if (basename === "mockData.ts") return true;
  // Codigo gerado (ex.: types.generated.ts do Supabase) nao e hardcode manual.
  if (/\.generated\.[^.]+$/.test(basename)) return true;
  return false;
}

function isScannableFile(filePath: string): boolean {
  const normalized = normalizePath(filePath).toLowerCase();
  return SCANNABLE_EXTENSIONS.some((extension) =>
    normalized.endsWith(extension),
  );
}

/**
 * Mascara comentarios (// e /* *\/) preservando offsets e quebras de linha,
 * sem tocar em strings/templates/regex. Sem isso, exemplos em JSDoc
 * (latitude: -12.9714, status = 'active') viram falso positivo e o
 * detector precisaria ser enfraquecido. Strings ' e " nao cruzam linha
 * (recuperacao de apostrofo em texto JSX).
 */
export function maskComments(content: string): string {
  const chars = content.split("");
  const blank = (from: number, to: number) => {
    for (let index = from; index < to; index += 1) {
      if (chars[index] !== "\n") chars[index] = " ";
    }
  };
  let index = 0;
  let previousSignificant = "";
  while (index < content.length) {
    const char = content[index];
    const next = content[index + 1] ?? "";
    if (char === "/" && next === "/") {
      const end = content.indexOf("\n", index);
      const stop = end === -1 ? content.length : end;
      blank(index, stop);
      index = stop;
      continue;
    }
    if (char === "/" && next === "*") {
      const end = content.indexOf("*/", index + 2);
      const stop = end === -1 ? content.length : end + 2;
      blank(index, stop);
      index = stop;
      continue;
    }
    if (char === "'" || char === '"' || char === "`") {
      const quote = char;
      index += 1;
      while (index < content.length) {
        const current = content[index];
        if (current === "\\") {
          index += 2;
          continue;
        }
        if (current === quote) {
          index += 1;
          break;
        }
        if (current === "\n" && quote !== "`") break;
        index += 1;
      }
      previousSignificant = quote;
      continue;
    }
    if (
      char === "/" &&
      (previousSignificant === "" ||
        "(=:[,!&|?{};+-*%^~".includes(previousSignificant) ||
        /(?:return|typeof|case|in|of)$/.test(previousSignificant))
    ) {
      // Literal regex: consome ate o fechamento fora de classe [].
      index += 1;
      let inClass = false;
      while (index < content.length) {
        const current = content[index];
        if (current === "\\") {
          index += 2;
          continue;
        }
        if (current === "[") inClass = true;
        if (current === "]") inClass = false;
        if (current === "\n") break;
        if (current === "/" && !inClass) {
          index += 1;
          break;
        }
        index += 1;
      }
      while (index < content.length && /[a-z]/i.test(content[index])) {
        index += 1;
      }
      previousSignificant = "/";
      continue;
    }
    if (!/\s/.test(char)) {
      previousSignificant = /[\w$]/.test(char)
        ? previousSignificant + char
        : char;
      if (!/[\w$]/.test(char)) previousSignificant = char;
    }
    index += 1;
  }
  return chars.join("");
}

// Grafias numericas: decimal, 1_000, .5, 1e3, 0x10, 0b101, 0o17, sufixo n.
const NUMERIC_LITERAL =
  "(?:0[xX][0-9a-fA-F][0-9a-fA-F_]*|0[bB][01][01_]*|0[oO][0-7][0-7_]*|\\d[\\d_]*(?:\\.\\d[\\d_]*)?(?:[eE][+-]?\\d[\\d_]*)?|\\.\\d[\\d_]*(?:[eE][+-]?\\d+)?)n?";
const NUMERIC_VALUE = `\\(?\\s*(-?\\s*${NUMERIC_LITERAL})\\s*\\)?`;
// Anotacao de tipo simples (number, Status, Foo[]): uniao (`Status | null`)
// fica de fora para nao flagrar default de parametro tipado com uniao.
const TYPE_ANNOTATION =
  "(?:\\s*:\\s*[A-Za-z_$][\\w$]*(?:<[^=;\\n]*>)?(?:\\[\\])?)?";

function keyAssignmentPattern(keys: string, value: string): RegExp {
  // Cobre: price: 10 | "price": 10 | price =\n 10 | price: number = 10 |
  // obj["price"] = 10. Comparacoes (==, ===, >=) nao casam: o `=` exige
  // nao ser seguido de `=` e o `:` de objeto nao existe em comparacao.
  // Sem `\?` opcional: `status?: "active" | "inactive"` e posicao de tipo
  // (literal union), nao atribuicao. O lookahead de `|` idem para
  // `status: "active" | "inactive"` em interface.
  return new RegExp(
    `(?:["'\`]?\\b(?:${keys})\\b["'\`]?(?:\\s*:(?!=)\\s*${value}(?!\\s*\\|)|${TYPE_ANNOTATION}\\s*=(?!=)\\s*${value}(?!\\s*\\|))|\\[\\s*["'\`](?:${keys})["'\`]\\s*\\]\\s*=(?!=)\\s*${value}(?!\\s*\\|))`,
    "gi",
  );
}

const PRICE_KEYS =
  "price|priceCents|fare|fareCents|tarifa|valor|preco|preço|amountCents";
const COORDINATE_KEYS = "lat|latitude|lng|lon|longitude";
const STATUS_VALUES = "active|inactive|pending|approved|rejected";
const STATUS_VALUE = `(["'\`])(?:${STATUS_VALUES})\\1`;

const COMMON_PATTERNS = [
  {
    makeRegex: () => keyAssignmentPattern(PRICE_KEYS, NUMERIC_VALUE),
    severity: "high" as const,
    type: "Preco hardcoded",
    valueGroup: 1,
    skipZero: false,
  },
  {
    makeRegex: () => keyAssignmentPattern(COORDINATE_KEYS, NUMERIC_VALUE),
    severity: "high" as const,
    type: "Coordenada hardcoded",
    valueGroup: 1,
    // lat/lng 0 e sentinela/acumulador ubíquo (sem coordenada), nao um
    // ponto hardcoded; inteiro nao-zero (lat: -13) continua flagrado.
    skipZero: true,
  },
  {
    makeRegex: () => keyAssignmentPattern("status", STATUS_VALUE),
    severity: "high" as const,
    type: "Status hardcoded",
    valueGroup: 0,
    skipZero: false,
  },
  {
    makeRegex: () =>
      /["'`]([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})["'`]/gi,
    severity: "high" as const,
    type: "UUID hardcoded",
    valueGroup: 0,
    skipZero: false,
  },
  {
    makeRegex: () =>
      /(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)["'`]([^"'`\n]*(?:mock-|__mocks__|\/data\/mock)[^"'`\n]*)["'`]/g,
    severity: "high" as const,
    type: "Import de mock em runtime",
    valueGroup: 0,
    skipZero: false,
  },
] as const;

const RESERVED_UUIDS = new Set([
  "00000000-0000-0000-0000-000000000000",
  "ffffffff-ffff-ffff-ffff-ffffffffffff",
]);

const LIMIT_EXPRESSION = `\\(?\\s*-?\\s*${NUMERIC_LITERAL}(?:\\s*(?:\\*\\*|[-+*/])\\s*\\(?\\s*-?\\s*${NUMERIC_LITERAL}\\s*\\)?)*\\s*\\)?`;
// Cobre MAX_X = 10, MAX_X: number = 10, MAX_X = (10), MAX_X = 1e3,
// MAX_X = 0x10, { MAX_X: 10 } e expressoes (512 * 1024).
function makeLimitPattern(): RegExp {
  return new RegExp(
    `\\b((?:MAX|MIN|LIMIT)_[A-Z0-9_]+)(?:${TYPE_ANNOTATION}\\s*=(?!=)|\\s*:(?!=))\\s*(${LIMIT_EXPRESSION})`,
    "g",
  );
}

export function parseNumericLiteral(token: string): number {
  return Number(token.replace(/[\s_]/g, "").replace(/n$/, ""));
}

/** Avalia expressao aritmetica so de literais numericos, sem eval. */
export function evaluateLimitExpression(expression: string): number {
  const tokens = expression.match(
    new RegExp(`${NUMERIC_LITERAL}|\\*\\*|[-+*/()]`, "g"),
  );
  if (!tokens) return Number.NaN;
  let position = 0;
  const peek = () => tokens[position];
  function parsePrimary(): number {
    const token = tokens[position];
    position += 1;
    if (token === "(") {
      const value = parseSum();
      position += 1; // consome ")"
      return value;
    }
    if (token === "-") return -parsePrimary();
    if (token === "+") return parsePrimary();
    return parseNumericLiteral(token ?? "");
  }
  function parsePower(): number {
    const base = parsePrimary();
    if (peek() === "**") {
      position += 1;
      return base ** parsePower();
    }
    return base;
  }
  function parseProduct(): number {
    let value = parsePower();
    while (peek() === "*" || peek() === "/") {
      const operator = tokens[position];
      position += 1;
      const operand = parsePower();
      value = operator === "*" ? value * operand : value / operand;
    }
    return value;
  }
  function parseSum(): number {
    let value = parseProduct();
    while (peek() === "+" || peek() === "-") {
      const operator = tokens[position];
      position += 1;
      const operand = parseProduct();
      value = operator === "+" ? value + operand : value - operand;
    }
    return value;
  }
  const result = parseSum();
  return position === tokens.length ? result : Number.NaN;
}

function isRegisteredDefensiveLocalBound(
  bounds: readonly DefensiveLocalBound[],
  filePath: string,
  constant: string,
  value: number,
): boolean {
  const normalized = normalizeSourcePath(filePath);
  return bounds.some(
    (bound) =>
      bound.file === normalized &&
      bound.constant === constant &&
      bound.value === value,
  );
}

function lineAt(content: string, index: number): number {
  let line = 1;
  for (let cursor = 0; cursor < index; cursor += 1) {
    if (content[cursor] === "\n") line += 1;
  }
  return line;
}

export function findHardcodeViolations(
  filePath: string,
  content: string,
  bounds: readonly DefensiveLocalBound[] = DEFENSIVE_LOCAL_BOUNDS,
): Violation[] {
  if (isHardcodeScanIgnored(filePath)) return [];
  if (!isScannableFile(filePath)) return [];

  const masked = maskComments(content);
  const originalLines = content.split("\n");
  const findings: Violation[] = [];
  const push = (
    index: number,
    type: string,
    severity: Violation["severity"],
  ) => {
    const line = lineAt(masked, index);
    findings.push({
      file: filePath,
      line,
      type,
      code: (originalLines[line - 1] ?? "").trim(),
      severity,
    });
  };

  for (const pattern of COMMON_PATTERNS) {
    for (const match of masked.matchAll(pattern.makeRegex())) {
      if (pattern.type === "UUID hardcoded") {
        const uuid = (match[1] ?? "").toLowerCase();
        // UUID nil/max sao sentinelas reservadas de validacao, nao IDs.
        if (RESERVED_UUIDS.has(uuid)) continue;
      }
      if (pattern.skipZero) {
        const raw = match[pattern.valueGroup] ?? match[2] ?? "";
        if (parseNumericLiteral(raw) === 0) continue;
      }
      push(match.index, pattern.type, pattern.severity);
    }
  }

  for (const match of masked.matchAll(makeLimitPattern())) {
    const [, constant, rawValue] = match;
    const value = evaluateLimitExpression(rawValue);
    if (isRegisteredDefensiveLocalBound(bounds, filePath, constant, value)) {
      continue;
    }
    push(match.index, "Limite operacional hardcoded", "high");
  }

  return findings.sort((left, right) => left.line - right.line);
}

/**
 * Valida o registry contra o repo: duplicidade, campos vazios, arquivo
 * ausente/ilegivel/fora da cobertura/ignorado e declaracao removida ou
 * com valor divergente sao erro. Registry obsoleto nao passa em silencio.
 */
export function validateDefensiveLocalBounds(
  bounds: readonly DefensiveLocalBound[],
  readFile: (path: string) => string,
): string[] {
  const errors: string[] = [];
  const seen = new Set<string>();
  for (const bound of bounds) {
    const label = `${bound.file} ${bound.constant}`;
    const key = `${bound.file}::${bound.constant}`;
    if (seen.has(key)) errors.push(`Registry duplicado: ${label}`);
    seen.add(key);
    if (bound.classification !== "defensive-local-bound") {
      errors.push(`Registry com classification invalida: ${label}`);
    }
    if (!/^(?:MAX|MIN|LIMIT)_[A-Z0-9_]+$/.test(bound.constant)) {
      errors.push(`Registry com constante fora do padrao: ${label}`);
    }
    if (!Number.isFinite(bound.value) || bound.value < 0) {
      errors.push(`Registry com valor invalido: ${label} = ${bound.value}`);
    }
    if (!bound.scope.trim() || !bound.rationale.trim()) {
      errors.push(`Registry sem scope/rationale: ${label}`);
    }
    const covered =
      HARDCODE_SCAN_FILES.includes(
        bound.file as (typeof HARDCODE_SCAN_FILES)[number],
      ) || HARDCODE_SCAN_DIRS.some((dir) => bound.file.startsWith(`${dir}/`));
    if (
      !covered ||
      isHardcodeScanIgnored(bound.file) ||
      !isScannableFile(bound.file)
    ) {
      errors.push(`Registry fora da cobertura do scan: ${label}`);
      continue;
    }
    let content: string;
    try {
      content = readFile(bound.file);
    } catch {
      errors.push(`Registry aponta para arquivo ausente/ilegivel: ${label}`);
      continue;
    }
    const declarations = [
      ...maskComments(content).matchAll(makeLimitPattern()),
    ].filter((match) => match[1] === bound.constant);
    if (declarations.length === 0) {
      errors.push(`Registry obsoleto, declaracao removida: ${label}`);
    } else if (declarations.length > 1) {
      errors.push(
        `Registry ambiguo, declaracao duplicada no arquivo: ${label}`,
      );
    } else if (evaluateLimitExpression(declarations[0][2]) !== bound.value) {
      errors.push(
        `Registry divergente do codigo: ${label} registrado=${bound.value} codigo=${declarations[0][2].trim()}`,
      );
    }
  }
  return errors;
}

export interface HardcodeFs {
  existsSync(path: string): boolean;
  readdirSync(path: string): string[];
  statSync(path: string): { isDirectory(): boolean; isFile(): boolean };
  readFileSync(path: string, encoding: "utf-8"): string;
}

const nodeFs: HardcodeFs = {
  existsSync,
  readdirSync: (path) => readdirSync(path),
  statSync,
  readFileSync: (path, encoding) => readFileSync(path, encoding),
};

export interface HardcodeScanResult {
  violations: Violation[];
  errors: string[];
  scannedFiles: number;
}

export function runHardcodeValidation(
  options: {
    rootDir?: string;
    fs?: HardcodeFs;
    bounds?: readonly DefensiveLocalBound[];
  } = {},
): HardcodeScanResult {
  const rootDir = options.rootDir ?? process.cwd();
  const fs = options.fs ?? nodeFs;
  const bounds = options.bounds ?? DEFENSIVE_LOCAL_BOUNDS;
  const violations: Violation[] = [];
  const errors: string[] = [];
  const visited = new Set<string>();
  let scannedFiles = 0;

  const absolute = (relativePath: string) => join(rootDir, relativePath);

  // Cobertura: nenhum item de src/ pode ficar sem classificacao.
  try {
    const classified = new Set<string>([
      ...HARDCODE_SCAN_DIRS,
      ...HARDCODE_SCAN_FILES,
      ...HARDCODE_DECLARED_EXCLUSIONS.map((exclusion) => exclusion.path),
    ]);
    for (const entry of fs.readdirSync(absolute("src"))) {
      const relativePath = `src/${entry}`;
      if (!classified.has(relativePath)) {
        errors.push(
          `Cobertura nao declarada: ${relativePath} nao esta em scan nem em exclusao declarada`,
        );
      }
    }
  } catch (error) {
    errors.push(`Diretorio src ausente/ilegivel: ${String(error)}`);
  }

  const scanFile = (relativePath: string) => {
    const normalized = normalizePath(relativePath);
    if (visited.has(normalized)) return;
    visited.add(normalized);
    if (isHardcodeScanIgnored(normalized) || !isScannableFile(normalized)) {
      return;
    }
    let content: string;
    try {
      content = fs.readFileSync(absolute(normalized), "utf-8");
    } catch (error) {
      errors.push(`Arquivo ilegivel no scan: ${normalized}: ${String(error)}`);
      return;
    }
    scannedFiles += 1;
    violations.push(...findHardcodeViolations(normalized, content, bounds));
  };

  const scanDirectory = (relativeDir: string) => {
    let entries: string[];
    try {
      entries = fs.readdirSync(absolute(relativeDir));
    } catch (error) {
      errors.push(
        `Diretorio declarado ausente/ilegivel: ${relativeDir}: ${String(error)}`,
      );
      return;
    }
    for (const entry of entries) {
      const relativePath = `${relativeDir}/${entry}`;
      let stat: { isDirectory(): boolean; isFile(): boolean };
      try {
        stat = fs.statSync(absolute(relativePath));
      } catch (error) {
        errors.push(
          `Entrada ilegivel no scan: ${relativePath}: ${String(error)}`,
        );
        continue;
      }
      if (stat.isDirectory()) {
        if (!isHardcodeScanIgnored(relativePath)) scanDirectory(relativePath);
      } else if (stat.isFile()) {
        scanFile(relativePath);
      } else {
        errors.push(`Entrada nao regular no scan: ${relativePath}`);
      }
    }
  };

  for (const dir of HARDCODE_SCAN_DIRS) {
    let isDirectory = false;
    try {
      isDirectory =
        fs.existsSync(absolute(dir)) &&
        fs.statSync(absolute(dir)).isDirectory();
    } catch {
      isDirectory = false;
    }
    if (!isDirectory) {
      errors.push(`Diretorio de scan ausente: ${dir}`);
      continue;
    }
    scanDirectory(dir);
  }

  for (const file of HARDCODE_SCAN_FILES) {
    let isFile = false;
    try {
      isFile =
        fs.existsSync(absolute(file)) && fs.statSync(absolute(file)).isFile();
    } catch {
      isFile = false;
    }
    if (!isFile) {
      errors.push(`Arquivo de scan ausente: ${file}`);
      continue;
    }
    scanFile(file);
  }

  errors.push(
    ...validateDefensiveLocalBounds(bounds, (path) =>
      fs.readFileSync(absolute(path), "utf-8"),
    ),
  );

  if (scannedFiles === 0) {
    errors.push("Scan vazio: nenhum arquivo escaneado (fail-closed)");
  }

  return { violations, errors, scannedFiles };
}

function printViolation(violation: Violation): void {
  console.log(`   ${violation.file}:${violation.line}`);
  console.log(`   Tipo: ${violation.type}`);
  console.log(`   Codigo: ${violation.code}\n`);
}

export function main(rootDir: string = process.cwd()): HardcodeScanResult {
  console.log("Iniciando validacao de hardcodes (fail-closed)...\n");
  for (const dir of HARDCODE_SCAN_DIRS) console.log(`Escaneando ${dir}...`);
  for (const file of HARDCODE_SCAN_FILES) console.log(`Escaneando ${file}...`);
  for (const exclusion of HARDCODE_DECLARED_EXCLUSIONS) {
    console.log(
      `Exclusao declarada: ${exclusion.path} (${exclusion.rationale})`,
    );
  }

  const result = runHardcodeValidation({ rootDir });

  console.log("\nRELATORIO DE VALIDACAO SSOT - HARDCODES\n");
  console.log("=".repeat(80));
  console.log(`Arquivos escaneados: ${result.scannedFiles}`);

  if (result.errors.length > 0) {
    console.log(`\nERROS DE COBERTURA/REGISTRY (${result.errors.length}):\n`);
    for (const error of result.errors) console.log(`   ${error}`);
  }

  if (result.violations.length === 0 && result.errors.length === 0) {
    console.log("\nNenhuma violacao encontrada.\n");
    return result;
  }

  if (result.violations.length > 0) {
    const byType = result.violations.reduce<Record<string, number>>(
      (summary, item) => {
        summary[item.type] = (summary[item.type] || 0) + 1;
        return summary;
      },
      {},
    );
    console.log(`\nVIOLACOES: ${result.violations.length}`);
    Object.entries(byType)
      .sort((left, right) => right[1] - left[1])
      .forEach(([type, count]) => console.log(`   ${type}: ${count}`));
    console.log("");
    result.violations.slice(0, 20).forEach(printViolation);
    if (result.violations.length > 20) {
      console.log(`   ... e mais ${result.violations.length - 20} violacoes.`);
    }
  }

  console.log("=".repeat(80));
  process.exitCode = 1;
  return result;
}

const isDirectExecution =
  Boolean(process.argv[1]) &&
  resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));

if (isDirectExecution) main();
