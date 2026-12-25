/**
 * SSOT de fidelidade do texto do usuário (onda 276, item UserText da 275).
 *
 * Regras únicas para toda superfície que lê texto livre (post, comentário,
 * chat de grupo, DM): quebras de linha são preservadas na renderização
 * (componente `UserText`), só `https://` explícito vira link e todo corte
 * de preview é por grafema — nunca por code unit, que parte emoji/acentuado
 * composto e gera `�`.
 */

export type UserTextSegment =
  | { kind: "text"; value: string }
  | { kind: "link"; value: string; href: string };

const HTTPS_URL_PATTERN = /https:\/\/[^\s<>"']+/gi;
const TRAILING_PUNCTUATION = /[.,;:!?)\]}>»”’]+$/;

function isSafeHttpsUrl(candidate: string): boolean {
  try {
    const url = new URL(candidate);
    return url.protocol === "https:" && url.hostname.includes(".");
  } catch {
    return false;
  }
}

/**
 * Divide o texto em segmentos de texto e link. Só `https://` explícito com
 * host válido vira link: `javascript:`, `data:`, `http://` e domínio pelado
 * permanecem texto puro (sem âncora), como decidido na varredura 275.
 */
export function splitUserTextSegments(text: string): UserTextSegment[] {
  const segments: UserTextSegment[] = [];
  let cursor = 0;

  for (const match of text.matchAll(HTTPS_URL_PATTERN)) {
    const raw = match[0];
    const start = match.index;
    const href = raw.replace(TRAILING_PUNCTUATION, "");
    if (!href || !isSafeHttpsUrl(href)) continue;

    if (start > cursor) {
      segments.push({ kind: "text", value: text.slice(cursor, start) });
    }
    segments.push({ kind: "link", value: href, href });
    cursor = start + href.length;
  }

  if (cursor < text.length) {
    segments.push({ kind: "text", value: text.slice(cursor) });
  }
  if (segments.length === 0) {
    segments.push({ kind: "text", value: text });
  }
  return segments;
}

type GraphemeSegmenter = {
  segment: (text: string) => Iterable<{ segment: string }>;
};
const SegmenterCtor = (
  Intl as unknown as {
    Segmenter?: new (
      locales: undefined,
      options: { granularity: "grapheme" },
    ) => GraphemeSegmenter;
  }
).Segmenter;
const graphemeSegmenter =
  typeof Intl !== "undefined" && SegmenterCtor
    ? new SegmenterCtor(undefined, { granularity: "grapheme" })
    : null;

export function splitGraphemes(text: string): string[] {
  if (graphemeSegmenter) {
    return Array.from(graphemeSegmenter.segment(text), (part) => part.segment);
  }
  return Array.from(text);
}

/**
 * Corta em no máximo `maxGraphemes` grafemas, sem partir emoji nem
 * caractere composto. Retorna o texto intacto se couber.
 */
export function truncateByGrapheme(text: string, maxGraphemes: number): string {
  if (maxGraphemes <= 0) return "";
  const graphemes = splitGraphemes(text);
  if (graphemes.length <= maxGraphemes) return text;
  return graphemes.slice(0, maxGraphemes).join("");
}

export function graphemeLength(text: string): number {
  return splitGraphemes(text).length;
}
