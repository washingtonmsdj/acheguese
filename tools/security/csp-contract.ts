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

export type HtmlTag = {
  name: string;
  attributes: Map<string, string>;
  /** Conteúdo bruto (só para elementos raw-text/RCDATA escaneados). */
  body?: string;
  /** false quando o elemento raw-text não tem tag de fechamento. */
  closed?: boolean;
};

const RAW_TEXT_ELEMENTS = new Set(["script", "style", "textarea", "title"]);

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  sol: "/",
  colon: ":",
  tab: "\t",
  newline: "\n",
};

export function decodeHtmlEntities(value: string): string {
  return value.replace(
    /&#x([0-9a-f]+);?|&#(\d+);?|&([a-z]+);/gi,
    (match, hex: string, dec: string, named: string) => {
      if (hex || dec) {
        const code = Number.parseInt(hex ?? dec, hex ? 16 : 10);
        return code >= 0 && code <= 0x10ffff
          ? String.fromCodePoint(code)
          : match;
      }
      return NAMED_ENTITIES[named.toLowerCase()] ?? match;
    },
  );
}

function parseAttributes(raw: string): Map<string, string> {
  const attributes = new Map<string, string>();
  let i = 0;
  while (i < raw.length) {
    // Separadores válidos entre atributos incluem "/" (ex.: <script/src=x>,
    // <body/onload=...>), não só whitespace.
    while (i < raw.length && /[\s/]/.test(raw[i])) i++;
    if (i >= raw.length) break;
    const nameStart = i;
    while (i < raw.length && !/[\s=/>]/.test(raw[i])) i++;
    const name = raw.slice(nameStart, i).toLowerCase();
    while (i < raw.length && /\s/.test(raw[i])) i++;
    let value = "";
    if (raw[i] === "=") {
      i++;
      while (i < raw.length && /\s/.test(raw[i])) i++;
      const quote = raw[i];
      if (quote === '"' || quote === "'") {
        const end = raw.indexOf(quote, i + 1);
        value = end === -1 ? raw.slice(i + 1) : raw.slice(i + 1, end);
        i = end === -1 ? raw.length : end + 1;
      } else {
        const valueStart = i;
        while (i < raw.length && !/[\s>]/.test(raw[i])) i++;
        value = raw.slice(valueStart, i);
      }
    }
    // Atributo duplicado: o navegador usa o primeiro.
    if (name && !attributes.has(name)) {
      attributes.set(name, decodeHtmlEntities(value));
    }
  }
  return attributes;
}

/**
 * Scanner de tags suficiente para o gate do index.html: respeita aspas nos
 * atributos (um ">" dentro de aspas não fecha a tag), pula comentários
 * (script/handler comentado não executa) e captura o corpo de elementos
 * raw-text mesmo sem fechamento (o navegador executa até o EOF).
 */
export function scanHtmlTags(html: string): HtmlTag[] {
  const tags: HtmlTag[] = [];
  let i = 0;
  while (i < html.length) {
    const lt = html.indexOf("<", i);
    if (lt === -1) break;
    if (html.startsWith("<!--", lt)) {
      const end = html.indexOf("-->", lt + 4);
      i = end === -1 ? html.length : end + 3;
      continue;
    }
    const nameMatch = /^<([a-zA-Z][^\s/>]*)/.exec(html.slice(lt));
    if (!nameMatch) {
      i = lt + 1;
      continue;
    }
    const name = nameMatch[1].toLowerCase();
    let j = lt + nameMatch[0].length;
    let quote = "";
    while (j < html.length) {
      const ch = html[j];
      if (quote) {
        if (ch === quote) quote = "";
      } else if (ch === '"' || ch === "'") {
        quote = ch;
      } else if (ch === ">") {
        break;
      }
      j++;
    }
    const attributes = parseAttributes(html.slice(lt + nameMatch[0].length, j));
    const tag: HtmlTag = { name, attributes };
    tags.push(tag);
    i = j + 1;
    if (RAW_TEXT_ELEMENTS.has(name)) {
      const closePattern = new RegExp(`</${name}(?=[\\s/>])`, "i");
      const rest = html.slice(i);
      const closeMatch = closePattern.exec(rest);
      if (closeMatch) {
        tag.body = rest.slice(0, closeMatch.index);
        tag.closed = true;
        const closeEnd = html.indexOf(">", i + closeMatch.index);
        i = closeEnd === -1 ? html.length : closeEnd + 1;
      } else {
        tag.body = rest;
        tag.closed = false;
        i = html.length;
      }
    }
  }
  return tags;
}

export type ScriptTag = {
  src?: string;
  type?: string;
  body: string;
  closed: boolean;
};

export function extractScriptTags(html: string): ScriptTag[] {
  return scanHtmlTags(html)
    .filter((tag) => tag.name === "script")
    .map((tag) => ({
      src: tag.attributes.get("src"),
      type: tag.attributes.get("type"),
      body: tag.body ?? "",
      closed: tag.closed ?? false,
    }));
}

const INERT_SCRIPT_TYPES = new Set([
  "application/json",
  "application/ld+json",
  "text/plain",
  "text/template",
]);

/** Bloco de dados inerte não executa; qualquer outro type é tratado como JS. */
export function isExecutableScriptType(type: string | undefined): boolean {
  if (type === undefined) return true;
  const normalized = type.trim().toLowerCase().split(";")[0].trim();
  return normalized === "" || !INERT_SCRIPT_TYPES.has(normalized);
}

function dangerousUrlScheme(value: string): string | undefined {
  // O parser de URL remove tab/LF/CR e ignora C0/espaço no início; entidades
  // já foram decodificadas no atributo. Ex.: "jav&#x09;ascript:" executa.
  const normalized = value
    .replace(/[\t\n\r]/g, "")
    .replace(/^[\u0000-\u0020]+/, "")
    .toLowerCase();
  if (normalized.startsWith("javascript:")) return "javascript:";
  if (normalized.startsWith("vbscript:")) return "vbscript:";
  if (/^data:\s*text\/html\b/.test(normalized)) return "data:text/html";
  return undefined;
}

/**
 * Superfície de execução inline do index.html: handlers on*, URLs
 * javascript:/vbscript:/data:text/html, <base href> (muda a resolução de
 * script relativo) e iframe srcdoc. Regex sobre o HTML cru perdia
 * <body/onload=...> e esquemas ofuscados com entidade/tab.
 */
export function validateIndexHtmlExecutionSurface(html: string): string[] {
  const errors: string[] = [];
  for (const tag of scanHtmlTags(html)) {
    if (tag.name === "base" && tag.attributes.has("href")) {
      errors.push(
        "<base href> no index.html muda a resolução de URLs relativas e não é permitido pelo gate CSP",
      );
    }
    if (tag.name === "iframe" && tag.attributes.has("srcdoc")) {
      errors.push("iframe srcdoc no index.html não é permitido pelo gate CSP");
    }
    for (const [attribute, value] of tag.attributes) {
      if (/^on[a-z]+$/.test(attribute)) {
        errors.push(
          `handler JavaScript inline detectado no index.html: <${tag.name} ${attribute}=...>`,
        );
        continue;
      }
      const scheme = dangerousUrlScheme(value);
      if (!scheme) continue;
      const navigable =
        attribute === "href" ||
        attribute === "action" ||
        attribute === "formaction" ||
        (tag.name === "object" && attribute === "data");
      const loadable =
        attribute === "src" &&
        (scheme !== "data:text/html" ||
          tag.name === "iframe" ||
          tag.name === "embed");
      if (navigable || loadable) {
        errors.push(
          `URL ${scheme} detectada no index.html: <${tag.name} ${attribute}=...>`,
        );
      }
    }
  }
  return errors;
}
