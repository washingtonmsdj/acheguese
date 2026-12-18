import type { UnifiedPost } from "@/shared/types/posts";
import { getRecordValue } from "@/shared/utils/recordLookup";
import { sanitizePostCount } from "@/shared/utils/postCounts";

export type TerritorialFeedChannel =
  | "todos"
  | "para_voce"
  | "empresas"
  | "eventos"
  | "alertas"
  | "oportunidades"
  | "vagas"
  | "moradores"
  | "classificados";

type FeedUserSignal = {
  location_id?: string;
};

const CHANNELS: TerritorialFeedChannel[] = [
  "moradores",
  "empresas",
  "eventos",
  "alertas",
  "oportunidades",
  "vagas",
  "classificados",
];

const INTENT_TO_CHANNELS: Record<string, TerritorialFeedChannel[]> = {
  discussao: ["moradores"],
  pergunta: ["moradores"],
  enquete: ["moradores"],
  recomendacao: ["moradores"],
  aviso_comunitario: ["moradores", "alertas"],
  alerta_urgente: ["alertas"],
  reportar_problema: ["alertas"],
  vaga: ["empresas", "oportunidades", "vagas"],
  oportunidade: ["empresas", "oportunidades", "vagas"],
  classificado: ["classificados"],
  promocao: ["empresas", "classificados"],
  servico: ["empresas", "classificados"],
  evento: ["eventos"],
  mutirao: ["eventos", "moradores"],
  encontro: ["eventos", "moradores"],
};

function norm(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function tokenize(value: string): string[] {
  return norm(value)
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

/**
 * Casamento por palavra, nunca por substring: "diariamente" não é "diária"
 * e padrão multi-palavra ("procuro trabalho") casa a sequência de tokens —
 * antes ele era comparado contra tokens isolados e nunca casava. Plural
 * simples ("oportunidades") e sufixo numérico de hashtag
 * ("oportunidade2026") seguem casando a palavra-base.
 */
function tokenMatchesWord(token: string, word: string): boolean {
  if (token === word || token === `${word}s`) return true;
  return token.startsWith(word) && /^[0-9]+$/.test(token.slice(word.length));
}

function includesAny(tokens: string[], patterns: string[]): boolean {
  return patterns.some((pattern) => {
    const words = tokenize(pattern);
    if (words.length === 0) return false;
    return tokens.some((_, start) =>
      words.every((word, offset) => {
        const token = tokens[start + offset];
        return token !== undefined && tokenMatchesWord(token, word);
      }),
    );
  });
}

function getTokens(post: UnifiedPost): string[] {
  return [
    ...tokenize(post.type ?? ""),
    ...tokenize(post.content_intent ?? ""),
    ...(post.distribution_channels ?? []).flatMap(tokenize),
    ...(post.tags ?? []).flatMap(tokenize),
    ...tokenize(post.content ?? ""),
  ];
}

function inferChannels(post: UnifiedPost): Set<TerritorialFeedChannel> {
  const channels = new Set<TerritorialFeedChannel>(["todos", "para_voce"]);

  for (const channel of post.distribution_channels ?? []) {
    const normalized = norm(channel) as TerritorialFeedChannel;
    if (normalized === "oportunidades") {
      channels.add("oportunidades");
      channels.add("vagas");
      continue;
    }
    if (normalized === "vagas") {
      channels.add("vagas");
      channels.add("oportunidades");
      continue;
    }
    if (CHANNELS.includes(normalized)) {
      channels.add(normalized);
    }
  }

  const intent = norm(post.content_intent ?? "");
  for (const channel of getRecordValue(INTENT_TO_CHANNELS, intent) ?? []) {
    channels.add(channel);
  }

  return channels;
}

function isOpportunityPost(post: UnifiedPost): boolean {
  const tokens = getTokens(post);
  return (
    post.content_intent === "oportunidade" ||
    post.display_format === "opportunity_card" ||
    includesAny(tokens, [
      "oportunidade",
      "freela",
      "freelancer",
      "diaria",
      "procuro trabalho",
      "ofereco trabalho",
    ])
  );
}

function scoreForYou(post: UnifiedPost, signal?: FeedUserSignal): number {
  const tokens = getTokens(post);
  const channels = inferChannels(post);
  const createdAt = new Date(post.created_at).getTime();
  const now = Date.now();
  const hoursSince = Math.max(0, (now - createdAt) / 36e5);

  let score = 0;
  score += Math.max(0, 40 - hoursSince);
  score += sanitizePostCount(post.likes_count) * 1.5;
  score += sanitizePostCount(post.comments_count) * 2;

  if (signal?.location_id && post.location_id && signal.location_id === post.location_id) {
    score += 30;
  }

  if (post.distribution_channels?.length) score += 6;
  if (post.content_intent) score += 6;
  if (channels.has("alertas")) score += 8;
  if (channels.has("eventos")) score += 6;
  if (includesAny(tokens, ["hoje", "agora", "amanha"])) score += 4;

  return score;
}

export function filterByTerritorialChannel(
  posts: UnifiedPost[],
  channel: TerritorialFeedChannel,
  signal?: FeedUserSignal,
): UnifiedPost[] {
  if (channel === "todos") return posts;

  if (channel === "para_voce") {
    return [...posts].sort((a, b) => scoreForYou(b, signal) - scoreForYou(a, signal));
  }

  if (channel === "oportunidades") {
    return posts.filter((post) => {
      const channels = inferChannels(post);
      return channels.has("oportunidades") || channels.has("vagas");
    });
  }

  return posts.filter((post) => inferChannels(post).has(channel));
}

export function rebalanceTerritorialMix(posts: UnifiedPost[]): UnifiedPost[] {
  if (posts.length <= 4) return posts;

  const opportunities = posts.filter(isOpportunityPost);
  if (opportunities.length === 0) return posts;

  const maxOpportunityRatio = 0.45;
  const maxOpportunities = Math.max(3, Math.floor(posts.length * maxOpportunityRatio));

  const result: UnifiedPost[] = [];
  let keptOpportunityCount = 0;
  const skippedOpportunityBuffer: UnifiedPost[] = [];

  for (const post of posts) {
    const opportunity = isOpportunityPost(post);
    if (!opportunity) {
      result.push(post);
      if (skippedOpportunityBuffer.length > 0 && keptOpportunityCount < maxOpportunities) {
        result.push(skippedOpportunityBuffer.shift() as UnifiedPost);
        keptOpportunityCount += 1;
      }
      continue;
    }

    const recentOpportunityStreak = result.slice(-2).filter(isOpportunityPost).length;
    if (keptOpportunityCount >= maxOpportunities || recentOpportunityStreak >= 2) {
      skippedOpportunityBuffer.push(post);
      continue;
    }

    result.push(post);
    keptOpportunityCount += 1;
  }

  // Rebalancear é reordenar, nunca filtrar: o excedente de oportunidades
  // vai para o fim do feed em vez de desaparecer dele.
  result.push(...skippedOpportunityBuffer);

  return result;
}
