export type TurnstileCspContractInput = {
  deployedCsp: string;
  ssotCsp: string;
  turnstileOrigin: string;
  turnstileScriptUrl: string;
  widgetSource: string;
};

export function parseCsp(value: string): Map<string, string[]> {
  const directives = new Map<string, string[]>();
  for (const section of value.split(";")) {
    const tokens = section.trim().split(/\s+/).filter(Boolean);
    if (tokens.length === 0) continue;
    // Semantica do browser: nome de diretiva e case-insensitive e, em
    // duplicidade, vale a PRIMEIRA ocorrencia (as demais sao ignoradas).
    // Ultima-vence aqui validaria uma CSP diferente da efetiva.
    const name = tokens[0].toLowerCase();
    if (!directives.has(name)) directives.set(name, tokens.slice(1));
  }
  return directives;
}

function duplicateDirectives(value: string): string[] {
  const seen = new Set<string>();
  const duplicates: string[] = [];
  for (const section of value.split(";")) {
    const name = section.trim().split(/\s+/).filter(Boolean)[0]?.toLowerCase();
    if (!name) continue;
    if (seen.has(name) && !duplicates.includes(name)) duplicates.push(name);
    seen.add(name);
  }
  return duplicates;
}

// Fontes que liberam script de (quase) qualquer origem ou execucao inline.
// Wildcard de subdominio nomeado (https://*.vercel.live) segue permitido:
// e deliberado e revisavel; `*`, esquema solto e host-curinga nao sao.
function isBroadScriptSource(source: string): boolean {
  const normalized = source.toLowerCase();
  return (
    normalized === "*" ||
    normalized === "'unsafe-inline'" ||
    normalized === "'unsafe-eval'" ||
    normalized === "'unsafe-hashes'" ||
    /^[a-z][a-z0-9+.-]*:$/.test(normalized) ||
    /^[a-z][a-z0-9+.-]*:\/\/\*(\/|$)/.test(normalized)
  );
}

const SCRIPT_DIRECTIVES = [
  "default-src",
  "script-src",
  "script-src-elem",
  "script-src-attr",
] as const;

// Diretivas de hardening que nao podem sumir nem afrouxar em silencio:
// sem elas o default do browser e permissivo (clickjacking, <object>,
// <base> sequestrando URLs relativas).
const REQUIRED_RESTRICTIVE_DIRECTIVES: Record<string, string[]> = {
  "frame-ancestors": ["'none'", "'self'"],
  "object-src": ["'none'", "'self'"],
  "base-uri": ["'none'", "'self'"],
};

/**
 * Fail-closed sobre a CSP EFETIVA de producao. O contrato Turnstile so
 * confere igualdade com o SSOT e a origem exata; editar SSOT+vercel.json
 * juntos com script-src-elem 'unsafe-inline', fonte ampla em script-src,
 * script-src-attr afrouxado ou sem frame-ancestors/object-src/base-uri
 * passava verde com a protecao desligada.
 */
export function validateProductionCspHardening(deployedCsp: string): string[] {
  const errors: string[] = [];

  for (const name of duplicateDirectives(deployedCsp)) {
    errors.push(
      `diretiva CSP duplicada (browser ignora as seguintes): ${name}`,
    );
  }

  const directives = parseCsp(deployedCsp);
  for (const directive of SCRIPT_DIRECTIVES) {
    const sources = directives.get(directive);
    if (!sources) continue;
    for (const source of sources) {
      if (isBroadScriptSource(source)) {
        errors.push(
          `${directive} de producao nao pode conter fonte ampla/inline: ${source}`,
        );
      }
    }
  }

  for (const [directive, allowed] of Object.entries(
    REQUIRED_RESTRICTIVE_DIRECTIVES,
  )) {
    const sources = directives.get(directive);
    if (!sources || sources.length === 0) {
      errors.push(`${directive} ausente na CSP de producao`);
      continue;
    }
    for (const source of sources) {
      if (!allowed.includes(source.toLowerCase())) {
        errors.push(
          `${directive} de producao so pode conter ${allowed.join(" ou ")}: ${source}`,
        );
      }
    }
  }

  return errors;
}

export type CspHeaderEntry = {
  source?: string;
  has?: unknown[];
  missing?: unknown[];
  headers?: Array<{ key?: string; value?: string }>;
};

// Unicos padroes de source da Vercel que cobrem todas as rotas, incl. a
// raiz. Qualquer outro escopo deixa o resto do site sem CSP.
const CATCH_ALL_SOURCES = new Set(["/(.*)", "/:path*"]);

/**
 * O header CSP precisa valer para o site inteiro. Contar "exatamente um
 * header" sem olhar o `source` aprovava CSP restrita a /admin/(.*), com
 * todas as demais rotas sem protecao. Condicoes has/missing tambem
 * restringem a aplicacao e nao sao aceitas para este header.
 */
export function validateCspHeaderScope(entries: CspHeaderEntry[]): string[] {
  const errors: string[] = [];
  for (const entry of entries) {
    const hasCsp = (entry.headers ?? []).some(
      (header) => header.key?.toLowerCase() === "content-security-policy",
    );
    if (!hasCsp) continue;
    if (!entry.source || !CATCH_ALL_SOURCES.has(entry.source)) {
      errors.push(
        `header Content-Security-Policy deve cobrir todas as rotas (source /(.*)); encontrado: ${entry.source ?? "(ausente)"}`,
      );
    }
    if ((entry.has?.length ?? 0) > 0 || (entry.missing?.length ?? 0) > 0) {
      errors.push(
        "header Content-Security-Policy nao pode ter condicoes has/missing que restrinjam sua aplicacao",
      );
    }
  }
  return errors;
}

function isGenericCloudflareWildcard(source: string): boolean {
  return /^https:\/\/\*\.(?:[^/]+\.)*cloudflare\.com$/i.test(source);
}

export function validateTurnstileCspContract({
  deployedCsp,
  ssotCsp,
  turnstileOrigin,
  turnstileScriptUrl,
  widgetSource,
}: TurnstileCspContractInput): string[] {
  const errors: string[] = [];

  if (deployedCsp !== ssotCsp) {
    errors.push(
      "CSP de vercel.json diverge do SSOT src/shared/config/security.config.ts",
    );
  }

  let scriptOrigin = "";
  try {
    scriptOrigin = new URL(turnstileScriptUrl).origin;
  } catch {
    errors.push("URL canonica do cliente Turnstile e invalida");
  }

  if (scriptOrigin && scriptOrigin !== turnstileOrigin) {
    errors.push("URL do cliente Turnstile diverge da origem canonica do SSOT");
  }

  if (
    widgetSource.includes("https://challenges.cloudflare.com") ||
    !/TURNSTILE_CLIENT_CONFIG\.scriptUrl/.test(widgetSource)
  ) {
    errors.push(
      "TurnstileWidget deve consumir TURNSTILE_CLIENT_CONFIG.scriptUrl sem origem hardcoded",
    );
  }

  const directives = parseCsp(deployedCsp);
  // script-src-elem, quando presente, substitui script-src para elementos
  // <script>: sem a origem exata nele o Turnstile e bloqueado mesmo com
  // script-src correto.
  const scriptDirectives = directives.has("script-src-elem")
    ? (["script-src", "script-src-elem", "frame-src"] as const)
    : (["script-src", "frame-src"] as const);
  for (const directive of scriptDirectives) {
    const sources = directives.get(directive) ?? [];
    if (!sources.includes(turnstileOrigin)) {
      errors.push(
        `${directive} deve conter a origem canonica exata do Turnstile: ${turnstileOrigin}`,
      );
    }
    if (sources.some(isGenericCloudflareWildcard)) {
      errors.push(
        `${directive} nao pode substituir a origem exata do Turnstile por wildcard Cloudflare`,
      );
    }
  }

  return errors;
}
