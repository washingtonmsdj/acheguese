import type { AIIntent, AIProvider, IntentParserInput } from "../domain/types";

const businessTerms = new Map<string, string>([
  ["pizzaria", "restaurante"],
  ["pizza", "restaurante"],
  ["restaurante", "restaurante"],
  ["comida", "restaurante"],
  ["lanche", "restaurante"],
  ["sushi", "restaurante"],
  ["mercado", "mercado"],
  ["supermercado", "mercado"],
  ["farmacia", "farmacia"],
  ["remedio", "farmacia"],
  ["academia", "lazer"],
  ["pet", "servicos"],
  ["loja", "todos"],
  ["empresa", "todos"],
]);

const serviceTerms = new Set([
  "advogado",
  "arquiteto",
  "chaveiro",
  "conserto",
  "diarista",
  "eletricista",
  "encanador",
  "jardineiro",
  "marceneiro",
  "mecanico",
  "pedreiro",
  "pintor",
  "profissional",
  "reparo",
  "servico",
  "tecnico",
]);

/**
 * Forma feminina da profissão -> termo canônico de `serviceTerms`.
 * Sem isto, "preciso de uma advogada"/"arquiteta"/"jardineira" caía em
 * `unknown` no fallback (o masculino não é substring do feminino) e a
 * busca nem acontecia, embora o Edge interprete. O canônico é o que
 * vai em `normalizedQuery`/`category`, igual à busca no masculino.
 * Ambíguos ficam fora de propósito: "mecânica"/"técnica"/"pedreira"
 * também são oficina/técnica/canteiro — não inventar serviço.
 */
const feminineServiceTerms = new Map<string, string>([
  ["advogada", "advogado"],
  ["arquiteta", "arquiteto"],
  ["chaveira", "chaveiro"],
  ["encanadora", "encanador"],
  ["jardineira", "jardineiro"],
  ["marceneira", "marceneiro"],
  ["pintora", "pintor"],
]);

const nonSearchIntents = [
  "piada",
  "conte uma piada",
  "me conte uma piada",
  "quem e",
  "qual a capital",
];

function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\w\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// Casamento por palavra inteira (plural simples s/es na última palavra):
// substring crua fazia "quem entrega" casar "quem e", "pet" casar em
// "competicao"/"petisco" e "entrega" casar em "entregador".
function hasTerm(text: string, term: string): boolean {
  const words = term.split(" ");
  const pattern = words
    .map((word, index) => (index === words.length - 1 ? `${word}(?:s|es)?` : word))
    .join(" ");
  return new RegExp(`\\b${pattern}\\b`).test(text);
}

function hasAny(text: string, terms: Iterable<string>): string | null {
  for (const term of terms) {
    if (hasTerm(text, term)) return term;
  }
  return null;
}

// Raio explicito no texto ("farmacia a 2 km", "eletricista ate 2,5 km",
// "pizzaria a 500 metros"): so o Edge emitia radiusKm, entao no fallback
// os handlers buscavam sem raio e devolviam resultado longe como se
// estivesse dentro do raio pedido (onda 320B). Le do texto cru dobrado
// porque normalize() apaga a virgula decimal. "km 32" (rodovia) nao casa:
// o numero vem antes da unidade. Acima do teto do schema (50 km) omite
// em vez de inventar um teto menor que o pedido ou derrubar a intencao;
// abaixo do piso do schema (0,5 km) usa o piso, mesmo contrato do Edge.
function parseRadiusKm(query: string): number | undefined {
  const folded = query
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  const decimal = folded.match(
    /\b(\d+)[.,](\d+)\s*(km|quilometros|quilometro|metros|metro|m)\b/,
  );
  const integer = decimal
    ? null
    : folded.match(
        /\b(\d+)\s*(km|quilometros|quilometro|metros|metro|m)\b/,
      );
  if (!decimal && !integer) return undefined;
  const value = decimal
    ? Number(`${decimal[1]}.${decimal[2]}`)
    : Number(integer?.[1]);
  const unit = decimal ? decimal[3] : (integer?.[2] ?? "");
  if (!Number.isFinite(value) || value <= 0) return undefined;
  const radiusKm = unit.startsWith("k") || unit.startsWith("q")
    ? value
    : value / 1000;
  if (radiusKm > 50) return undefined;
  return Math.max(0.5, radiusKm);
}

/**
 * Palavras que são filtro/pedido, não qualificador buscável: delivery,
 * aberto agora e urgente já viram tag/filtro; "quero uma", "perto de mim" e
 * conectivos não aparecem em nome/descrição e, como termo AND do texto
 * buscado, zerariam a busca. Todo o resto é qualificador e fica — descartá-lo
 * ("pizzaria vegana" → "pizzaria") devolvia resultado sem o qualificador
 * como se ele tivesse sido aplicado.
 */
const nonQualifierTokens = new Set([
  "a", "agora", "algum", "alguma", "aqui", "ate", "bairro", "buscando",
  "busco", "cidade", "com", "da", "das", "de", "delivery", "do", "dos",
  "e", "em", "entrega", "favor", "meu", "mim", "minha", "na", "nas", "no",
  "nos", "o", "onde", "os", "para", "perto", "por", "pra", "preciso",
  "procura", "procurando", "procuro", "quero", "que", "raio", "tem", "um",
  "uma", "umas", "uns", "urgente", "urgentes", "sem", "nao", "nunca", "nem",
]);

function qualifiedQuery(
  normalized: string,
  matchedTerm: string,
  aliases: readonly string[] = [],
): string {
  // Raio explícito é filtro (radiusKm), não termo de texto: "a 2 km" /
  // "até 2,5 km" (a vírgula decimal já virou espaço no normalize()).
  const withoutRadius = normalized
    .replace(/\b\d+ \d+ (?:km|quilometros|quilometro|metros|metro|m)\b/g, " ")
    .replace(/\b\d+ (?:km|quilometros|quilometro|metros|metro|m)\b/g, " ");
  const kept = withoutRadius
    .split(" ")
    .filter(
      (token) =>
        token.length > 0 &&
        !nonQualifierTokens.has(token) &&
        !/^abert[oa]s?$/.test(token),
    );
  // O termo casado entra na forma canônica: plural ("pets",
  // "encanadores") e feminino ("advogada") viram o canônico, nunca
  // "advogado advogada" nem o plural cru como termo de busca.
  const aliasSet = new Set(aliases);
  const canonical = kept.map((token) =>
    token === matchedTerm ||
    token === `${matchedTerm}s` ||
    token === `${matchedTerm}es` ||
    aliasSet.has(token) ||
    [...aliasSet].some(
      (alias) => token === `${alias}s` || token === `${alias}es`,
    )
      ? matchedTerm
      : token,
  );
  const qualified = [...new Set(canonical)].join(" ");
  if (!qualified) return matchedTerm;
  return qualified.split(" ").includes(matchedTerm)
    ? qualified
    : `${matchedTerm} ${qualified}`;
}

const NEGATION_TOKENS = new Set(["sem", "nao", "nunca", "nem"]);

/**
 * Termo de filtro só conta quando pedido, não quando negado:
 * "pizzaria sem delivery" / "que não faz entrega" /
 * "não precisa estar aberta agora" não podem marcar o filtro —
 * o handler filtraria o oposto do que foi pedido. A negação vale
 * para a ocorrência (janela de 3 tokens antes); uma menção
 * positiva depois ("sem delivery no balcão, mas com entrega")
 * volta a marcar.
 */
function hasNonNegatedTerm(text: string, term: RegExp): boolean {
  const tokens = text.split(" ").filter(Boolean);
  return tokens.some((token, index) => {
    if (!term.test(token)) return false;
    const preceding = tokens.slice(Math.max(0, index - 3), index);
    return !preceding.some((previous) => NEGATION_TOKENS.has(previous));
  });
}

export class RuleBasedAIProvider implements AIProvider {
  async parseIntent(input: IntentParserInput): Promise<AIIntent> {
    const normalized = normalize(input.query);
    const radiusKm = parseRadiusKm(input.query);
    const tags: string[] = [];

    if (nonSearchIntents.some((term) => hasTerm(normalized, term))) {
      return {
        type: "unknown",
        query: input.query,
        normalizedQuery: normalized || "unknown",
        confidence: 0.05,
        filters: { tags },
        source: "fallback",
      };
    }

    if (hasNonNegatedTerm(normalized, /^(delivery|entregas?)$/)) tags.push("delivery");
    if (hasTerm(normalized, "barato") || hasTerm(normalized, "preco baixo")) tags.push("barato");
    // "aberto agora" é horário de funcionamento, não urgência: o "agora"
    // dessa expressão não marca urgente (fora dela, continua marcando).
    const withoutOpenNow = normalized.replace(/\babert[oa]s?\s+agora\b/g, " ");
    if (hasTerm(normalized, "urgente") || hasTerm(withoutOpenNow, "agora")) tags.push("urgente");
    if (hasNonNegatedTerm(normalized, /^abert[oa]s?$/)) tags.push("aberto_agora");

    const businessTerm = hasAny(normalized, businessTerms.keys());
    if (businessTerm) {
      const category = businessTerms.get(businessTerm);
      return {
        type: "business_search",
        query: input.query,
        normalizedQuery: qualifiedQuery(normalized, businessTerm),
        confidence: 0.82,
        filters: {
          category: category === "todos" ? undefined : category,
          tags,
          radiusKm,
          delivery: tags.includes("delivery"),
          urgent: tags.includes("urgente"),
          priceHint: tags.includes("barato") ? "cheap" : undefined,
        },
        source: "fallback",
      };
    }

    const matchedServiceTerm =
      hasAny(normalized, serviceTerms) ??
      hasAny(normalized, feminineServiceTerms.keys());
    const serviceTerm = matchedServiceTerm
      ? (feminineServiceTerms.get(matchedServiceTerm) ?? matchedServiceTerm)
      : null;
    if (serviceTerm) {
      return {
        type: "service_search",
        query: input.query,
        normalizedQuery: qualifiedQuery(normalized, serviceTerm, [
          ...(matchedServiceTerm ? [matchedServiceTerm] : []),
          ...[...feminineServiceTerms.entries()]
            .filter(([, canonical]) => canonical === serviceTerm)
            .map(([feminine]) => feminine),
        ]),
        confidence: 0.78,
        filters: {
          category: serviceTerm === "servico" || serviceTerm === "profissional" ? undefined : serviceTerm,
          tags,
          radiusKm,
          urgent: tags.includes("urgente"),
          priceHint: tags.includes("barato") ? "cheap" : undefined,
        },
        source: "fallback",
      };
    }

    return {
      type: "unknown",
      query: input.query,
      normalizedQuery: normalized || input.query,
      confidence: normalized.length >= 2 ? 0.2 : 0.1,
      filters: { tags },
      source: "fallback",
    };
  }
}
