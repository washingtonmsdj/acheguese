import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Gate fail-closed do robots.txt publicavel (SEO).
//
// Defeito (matriz pente-fino, "robots grupos"): o public/robots.txt tinha
// grupos especificos `User-agent: Googlebot` e `User-agent: Bingbot` so com
// `Allow: /`. Pelo protocolo (RFC 9309), o crawler usa SOMENTE o grupo mais
// especifico que casa com ele — as regras do grupo `*` nao sao herdadas.
// Ou seja, justamente Google e Bing podiam rastrear /admin/, /conta/,
// /checkout/, /pagamento/, /central/ e /api/, que o grupo `*` bloqueava
// para todos os outros. Nenhum validador conferia o arquivo.
//
// Este gate reprova: arquivo ausente/vazio/ilegivel, linha malformada ou
// diretiva desconhecida (typo tipo `Disalow:` seria ignorado em silencio
// pelo crawler), grupo duplicado para o mesmo agente, ausencia do grupo
// `*`, grupo `*` sem algum dos prefixos privados obrigatorios, grupo
// especifico mais fraco que o `*` (sem repetir todos os bloqueios e sem
// `Disallow: /` total), `Allow` que reabre prefixo privado e ausencia de
// linha `Sitemap:` https valida.

export const REQUIRED_PRIVATE_DISALLOWS = [
  "/admin/",
  "/conta/",
  "/checkout/",
  "/pagamento/",
  "/central/",
  "/api/",
];

const KNOWN_DIRECTIVES = new Set([
  "user-agent",
  "allow",
  "disallow",
  "crawl-delay",
  "sitemap",
]);

function parseRobotsTxt(content, failures) {
  const groups = [];
  const sitemaps = [];
  let current = null;
  // Grupo novo comeca quando um User-agent aparece depois de regras.
  let currentHasRules = false;

  const lines = content.replace(/^\uFEFF/, "").split(/\r?\n/);
  lines.forEach((rawLine, index) => {
    const lineNumber = index + 1;
    const line = rawLine.replace(/#.*$/, "").trim();
    if (!line) return;

    const separator = line.indexOf(":");
    if (separator <= 0) {
      failures.push(`linha ${lineNumber} malformada (sem diretiva): ${rawLine.trim()}`);
      return;
    }
    const directive = line.slice(0, separator).trim().toLowerCase();
    const value = line.slice(separator + 1).trim();

    if (!KNOWN_DIRECTIVES.has(directive)) {
      failures.push(
        `linha ${lineNumber}: diretiva desconhecida "${directive}" (crawler ignora em silencio)`,
      );
      return;
    }

    if (directive === "sitemap") {
      sitemaps.push(value);
      return;
    }

    if (directive === "user-agent") {
      if (!value) {
        failures.push(`linha ${lineNumber}: User-agent vazio`);
        return;
      }
      if (!current || currentHasRules) {
        current = { agents: [], allow: [], disallow: [], crawlDelay: null };
        groups.push(current);
        currentHasRules = false;
      }
      current.agents.push(value.toLowerCase());
      return;
    }

    if (!current) {
      failures.push(
        `linha ${lineNumber}: diretiva "${directive}" antes de qualquer User-agent`,
      );
      return;
    }
    currentHasRules = true;

    if (directive === "crawl-delay") {
      if (!/^\d+(\.\d+)?$/.test(value)) {
        failures.push(`linha ${lineNumber}: Crawl-delay invalido: ${value || "(vazio)"}`);
      } else {
        current.crawlDelay = Number(value);
      }
      return;
    }

    // allow / disallow
    if (!value) {
      failures.push(
        `linha ${lineNumber}: ${directive} vazio (equivale a liberar tudo)`,
      );
      return;
    }
    if (!value.startsWith("/") && !value.startsWith("*")) {
      failures.push(`linha ${lineNumber}: caminho de ${directive} sem "/": ${value}`);
      return;
    }
    current[directive].push(value);
  });

  return { groups, sitemaps };
}

function checkGroupBlocksPrivatePrefixes(group, failures) {
  const label = group.agents.join(", ");
  if (group.disallow.includes("/")) return; // bloqueio total: mais forte que o *
  for (const prefix of REQUIRED_PRIVATE_DISALLOWS) {
    if (!group.disallow.includes(prefix)) {
      failures.push(
        `grupo "${label}" nao bloqueia ${prefix} (grupo especifico nao herda o "*")`,
      );
    }
  }
  for (const allowed of group.allow) {
    const literal = allowed.split("*")[0];
    for (const prefix of REQUIRED_PRIVATE_DISALLOWS) {
      if (literal.startsWith(prefix)) {
        failures.push(
          `grupo "${label}" reabre prefixo privado com Allow: ${allowed}`,
        );
      }
    }
  }
}

export function validateRobotsTxt(content) {
  const failures = [];
  if (typeof content !== "string" || !content.replace(/#.*$/gm, "").trim()) {
    return ["robots.txt vazio ou so com comentarios"];
  }

  const { groups, sitemaps } = parseRobotsTxt(content, failures);

  if (groups.length === 0) {
    failures.push("robots.txt sem nenhum grupo User-agent");
  }

  const seenAgents = new Set();
  for (const group of groups) {
    for (const agent of group.agents) {
      if (seenAgents.has(agent)) {
        failures.push(`grupo duplicado para User-agent: ${agent}`);
      }
      seenAgents.add(agent);
    }
  }

  if (!seenAgents.has("*")) {
    failures.push('robots.txt sem grupo "User-agent: *"');
  }

  for (const group of groups) {
    checkGroupBlocksPrivatePrefixes(group, failures);
  }

  if (sitemaps.length === 0) {
    failures.push("robots.txt sem linha Sitemap:");
  }
  for (const sitemap of sitemaps) {
    let url;
    try {
      url = new URL(sitemap);
    } catch {
      failures.push(`Sitemap nao e URL absoluta valida: ${sitemap}`);
      continue;
    }
    if (url.protocol !== "https:" || !url.pathname.endsWith("/sitemap.xml")) {
      failures.push(`Sitemap deve ser https e terminar em /sitemap.xml: ${sitemap}`);
    }
  }

  return failures;
}

export function validateRobotsFile(targetDir) {
  const robotsPath = targetDir.endsWith("robots.txt")
    ? targetDir
    : path.join(targetDir, "robots.txt");
  let content;
  try {
    content = fs.readFileSync(robotsPath, "utf8");
  } catch {
    return [`robots.txt ausente ou ilegivel: ${robotsPath}`];
  }
  return validateRobotsTxt(content);
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  const targetDir = process.argv[2] ?? "public";
  const failures = validateRobotsFile(targetDir);

  if (failures.length > 0) {
    console.error("[robots-txt] FALHOU:");
    for (const failure of failures) console.error(`  - ${failure}`);
    console.error(
      "[robots-txt] grupo especifico nao herda as regras do \"*\": " +
        "todo grupo repete os bloqueios privados ou bloqueia tudo",
    );
    process.exit(1);
  }

  console.log(`[robots-txt] ok: ${path.join(targetDir, "robots.txt")}`);
}
