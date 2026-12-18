// SSOT de indexacao: unica fonte dos prefixos nao-indexaveis, das rotas
// publicas exigidas no sitemap e do robots.txt gerado. Prefixo novo entra
// aqui ou nao existe; public/robots.txt e gerado (generate:robots), nunca
// editado a mao, e validate-production-sitemap.mjs reprova qualquer drift.
export const CANONICAL_ORIGIN = "https://acheguese.com.br";

export const REQUIRED_PATHS = Object.freeze([
  "/",
  "/perto-de-mim",
  "/comercio",
  "/gastronomia",
  "/servicos",
  "/agenda",
  "/como-funciona",
  "/ba/salvador",
  "/sobre",
  "/contato",
  "/termos",
  "/privacidade",
]);

// /modal-auth nao entra: sem rota correspondente em src/ (morto).
// /api e /pagamento entram: validador robots (292B) exige bloqueio. Cada prefixo casa a home exata e os filhos no robots via
// par `Disallow: /prefixo$` + `Disallow: /prefixo/`.
export const NON_INDEXABLE_PREFIXES = Object.freeze([
  "/admin",
  "/central",
  "/conta",
  "/settings",
  "/notificacoes",
  "/mensagens",
  "/chat",
  "/login",
  "/cadastro",
  "/onboarding",
  "/aceitar-termos",
  "/reset-password",
  "/checkout",
  "/planos",
  "/busca",
  "/buscar",
  "/pagamento",
  "/api",
]);

export const BLOCKED_USER_AGENTS = Object.freeze([
  "AhrefsBot",
  "SemrushBot",
  "MJ12bot",
  "DotBot",
]);

export function assertNonIndexableSsot(
  prefixes = NON_INDEXABLE_PREFIXES,
  requiredPaths = REQUIRED_PATHS,
) {
  const seen = new Set();
  for (const prefix of prefixes) {
    if (!/^\/[a-z0-9-]+$/.test(prefix)) {
      throw new Error(
        `non-indexable prefix must match ^/[a-z0-9-]+$ (no trailing slash, no wildcard): ${prefix}`,
      );
    }
    if (seen.has(prefix)) {
      throw new Error(`duplicate non-indexable prefix: ${prefix}`);
    }
    seen.add(prefix);
    for (const requiredPath of requiredPaths) {
      if (requiredPath === prefix || requiredPath.startsWith(`${prefix}/`)) {
        throw new Error(
          `non-indexable prefix ${prefix} collides with required public path ${requiredPath}`,
        );
      }
    }
  }
}

export function renderRobotsTxt() {
  assertNonIndexableSsot();
  const lines = [
    "# Gerado de tools/release/non-indexable-routes.mjs - nao editar",
    "User-agent: *",
    "Allow: /",
  ];
  for (const prefix of NON_INDEXABLE_PREFIXES) {
    // O $ ancora a home exata sem barrar vizinhos de segmento (/conta
    // nao pode barrar /contato); a barra cobre os filhos.
    lines.push(`Disallow: ${prefix}$`, `Disallow: ${prefix}/`);
  }
  lines.push("", `Sitemap: ${CANONICAL_ORIGIN}/sitemap.xml`);
  for (const userAgent of BLOCKED_USER_AGENTS) {
    lines.push("", `User-agent: ${userAgent}`, "Disallow: /");
  }
  return `${lines.join("\n")}\n`;
}

// Parser RFC 9309 fail-closed: diretiva orfa (sem grupo vigente, ex. apos
// linha em branco), diretiva desconhecida, grupo duplicado para o mesmo
// UA ou linha malformada lancam erro em vez de serem ignorados.
export function parseRobotsGroups(text) {
  const groups = [];
  const sitemaps = [];
  const seenUserAgents = new Set();
  let current = null;

  for (const rawLine of String(text).split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim();
    if (!line) {
      current = null;
      continue;
    }
    const match = /^([A-Za-z-]+)\s*:\s*(\S.*)?$/.exec(line);
    if (!match) {
      throw new Error(`robots.txt malformed line: ${rawLine}`);
    }
    const directive = match[1].toLowerCase();
    const value = (match[2] ?? "").trim();
    if (!value) {
      throw new Error(`robots.txt directive without value: ${rawLine}`);
    }

    if (directive === "sitemap") {
      sitemaps.push(value);
      continue;
    }
    if (directive === "user-agent") {
      if (seenUserAgents.has(value.toLowerCase())) {
        throw new Error(`robots.txt duplicate group for user-agent: ${value}`);
      }
      seenUserAgents.add(value.toLowerCase());
      if (!current || current.rules.length > 0) {
        current = { userAgents: [], rules: [] };
        groups.push(current);
      }
      current.userAgents.push(value);
      continue;
    }
    if (directive === "allow" || directive === "disallow") {
      if (!current) {
        throw new Error(
          `robots.txt orphan ${directive} directive without user-agent group: ${rawLine}`,
        );
      }
      if (!value.startsWith("/")) {
        throw new Error(
          `robots.txt rule pattern must start with /: ${rawLine}`,
        );
      }
      current.rules.push({ type: directive, pattern: value });
      continue;
    }
    throw new Error(`robots.txt unknown directive: ${directive}`);
  }

  if (groups.length === 0) {
    throw new Error("robots.txt contains no user-agent group");
  }
  return { groups, sitemaps };
}

function ruleMatches(pattern, path) {
  const anchored = pattern.endsWith("$");
  const body = anchored ? pattern.slice(0, -1) : pattern;
  const regex = new RegExp(
    `^${body
      .split("*")
      .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
      .join(".*")}${anchored ? "$" : ""}`,
  );
  return regex.test(path);
}

// RFC 9309: vale so o grupo mais especifico (sem heranca do `*`); dentro
// dele, a regra mais longa vence e Allow vence empate.
export function isAllowedByRobots(parsed, userAgent, path) {
  const ua = String(userAgent).toLowerCase();
  let bestGroup = null;
  let bestSpecificity = -1;
  for (const group of parsed.groups) {
    for (const token of group.userAgents) {
      const normalized = token.toLowerCase();
      const specificity =
        normalized === "*"
          ? 0
          : ua.startsWith(normalized)
            ? normalized.length
            : -1;
      if (specificity > bestSpecificity) {
        bestSpecificity = specificity;
        bestGroup = group;
      }
    }
  }
  if (!bestGroup) return true;

  let verdict = true;
  let verdictLength = -1;
  for (const rule of bestGroup.rules) {
    if (!ruleMatches(rule.pattern, path)) continue;
    const length = rule.pattern.replace(/[*$]/g, "").length;
    if (
      length > verdictLength ||
      (length === verdictLength && rule.type === "allow")
    ) {
      verdictLength = length;
      verdict = rule.type === "allow";
    }
  }
  return verdict;
}

// Guard semantico + byte-igualdade: e isto que impede a regressao
// original (grupo Googlebot/Bingbot so com Allow: / anulando os Disallow
// do `*`) de voltar verde.
export function assertRobotsMatchesSsot(text) {
  assertNonIndexableSsot();
  const parsed = parseRobotsGroups(text);

  const allowedUserAgents = new Set([
    "*",
    ...BLOCKED_USER_AGENTS.map((ua) => ua.toLowerCase()),
  ]);
  for (const group of parsed.groups) {
    for (const userAgent of group.userAgents) {
      if (!allowedUserAgents.has(userAgent.toLowerCase())) {
        throw new Error(
          `robots.txt group for ${userAgent} is not in the SSOT allowlist; ` +
            "a specific group would override the wildcard Disallow rules",
        );
      }
    }
  }

  for (const userAgent of ["*", "Googlebot", "Bingbot"]) {
    for (const prefix of NON_INDEXABLE_PREFIXES) {
      for (const path of [prefix, `${prefix}/filho`]) {
        if (isAllowedByRobots(parsed, userAgent, path)) {
          throw new Error(
            `robots.txt allows ${userAgent} on non-indexable path ${path}`,
          );
        }
      }
    }
    for (const path of REQUIRED_PATHS) {
      if (!isAllowedByRobots(parsed, userAgent, path)) {
        throw new Error(
          `robots.txt blocks ${userAgent} on required public path ${path}`,
        );
      }
    }
  }
  for (const userAgent of BLOCKED_USER_AGENTS) {
    for (const path of ["/", "/contato"]) {
      if (isAllowedByRobots(parsed, userAgent, path)) {
        throw new Error(
          `robots.txt allows blocked bot ${userAgent} on ${path}`,
        );
      }
    }
  }

  if (text !== renderRobotsTxt()) {
    throw new Error(
      "robots.txt drifted from tools/release/non-indexable-routes.mjs; " +
        "run npm run generate:robots and commit the generated file",
    );
  }
}
