import { graphemeLength, truncateByGrapheme } from "@/shared/utils/userText";

const TECHNICAL_SEED_PREFIXES = ["MOCK", "SEED", "DEV", "TEST"] as const;

function findTechnicalSeedPrefixEnd(value: string): number {
  let cursor = 0;

  while (cursor < value.length && value.charCodeAt(cursor) <= 32) cursor += 1;

  let lastMatchEnd = cursor;
  let matched = false;

  while (value[cursor] === "[") {
    const closing = value.indexOf("]", cursor + 1);
    if (closing === -1) break;

    const marker = value.slice(cursor + 1, closing).toUpperCase();
    // The prefix must be a bounded token: "[TEST]"/"[MOCK_FEED_SEED_V1]" are
    // technical markers, but user words that merely start with one
    // ("[Teste]", "[Devocional]", "[Mocktail]") are real post content and
    // must neither be stripped nor filtered out of the feed.
    const isSeedMarker = TECHNICAL_SEED_PREFIXES.some((prefix) => {
      if (!marker.startsWith(prefix)) return false;
      const next = marker.charAt(prefix.length);
      return next === "" || !/\p{L}/u.test(next);
    });
    if (!isSeedMarker) break;

    cursor = closing + 1;
    while (cursor < value.length && value.charCodeAt(cursor) <= 32) cursor += 1;
    lastMatchEnd = cursor;
    matched = true;
  }

  return matched ? lastMatchEnd : 0;
}

export function hasTechnicalSeedMarker(content: string | null | undefined): boolean {
  return findTechnicalSeedPrefixEnd(content ?? "") > 0;
}

/**
 * Corpo do post como o autor escreveu: remove só o marcador técnico de
 * seed e apara as pontas. Quebras de linha e parágrafos são preservados —
 * quem renderiza é o `UserText` (SSOT). Nunca colapsar whitespace aqui:
 * isso é papel exclusivo do preview/título abaixo (onda 275/276).
 */
export function stripTechnicalSeedMarker(content: string | null | undefined): string {
  const value = content ?? "";
  const prefixEnd = findTechnicalSeedPrefixEnd(value);
  return value.slice(prefixEnd).trim();
}

/**
 * Forma de uma linha só, para preview/título/alt: colapsa whitespace.
 * Não usar no corpo do post.
 */
export function normalizePublicPostPreviewContent(
  content: string | null | undefined,
): string {
  return stripTechnicalSeedMarker(content).replace(/\s+/g, " ").trim();
}

export function getPublicPostPreview(
  content: string | null | undefined,
  maxLength: number,
  fallback = "Publicação da comunidade local.",
): string {
  const normalized = normalizePublicPostPreviewContent(content);
  if (!normalized) return fallback;
  if (graphemeLength(normalized) <= maxLength) return normalized;
  return `${truncateByGrapheme(normalized, Math.max(maxLength - 1, 0)).trim()}...`;
}
