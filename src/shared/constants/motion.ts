/**
 * Constantes de motion (SSOT).
 *
 * A fonte visual e o CSS (`--duration-*` / `--ease-standard` em
 * `src/index.css`, expostos por `THEME.transition` em `src/styles/theme.ts`).
 * Este modulo e o espelho tipado para consumidores JS (framer-motion, mapa,
 * timers de animacao), que nao leem variavel CSS. A paridade entre os dois
 * lados e travada por `tests/architecture/motion-table-ssot.test.ts`:
 * mudar um lado sem o outro reprova o guard.
 *
 * Duracao nova entra primeiro como token CSS; literal solto em componente
 * (0.2, 0.3, 500...) e divida, nao estilo.
 *
 * Decisao sobre os valores fora da escala de interacao (auditoria
 * 2026-12-14, apos a migracao dos literais na escala): arredondar
 * 0.35/0.4/0.45/0.6 para 0.3/0.5 mudaria o visual de 25 sitios sem QA de
 * design, entao eles viram uma segunda escala nomeada, a expressiva
 * (entrada de conteudo, fade de landing, spring de selecao), preservando
 * os valores exatos ja em producao. Ela e JS-only de proposito: nao tem
 * consumidor CSS e nao entra em `THEME.transition` (que e a escala de
 * interacao); se um dia tiver, ganha token `--duration-*` e paridade.
 *
 * Fora das duas escalas, por categoria e nao por esquecimento:
 * - progresso/loop/ambiente framer (1s barra de ocupacao, 1.2/2s pulso e
 *   giro, 10s brilho ambiente): duracao e o efeito, nao feedback;
 * - camera de mapa (500/800/1000ms), toast (5000/8000ms) e duracao de
 *   rota OSRM: dominios em ms, nao motion de UI;
 * - classes Tailwind de 700ms (zoom de imagem) e 1000ms (caret OTP):
 *   decorativos Tailwind declarados.
 * O guard congela as contagens dessas categorias: valor ou sitio novo
 * exige atualizar o baseline conscientemente, com a categoria nomeada.
 */

/** Duracoes da escala de interacao, em milissegundos (espelho do CSS). */
export const MOTION_DURATION_MS = {
  fast: 150,
  normal: 200,
  slow: 300,
  deliberate: 500,
} as const;

/** Mesma escala em segundos, formato do framer-motion. */
export const MOTION_DURATION_S = {
  /** Reduced-motion: sem transicao. */
  instant: 0,
  fast: MOTION_DURATION_MS.fast / 1000,
  normal: MOTION_DURATION_MS.normal / 1000,
  slow: MOTION_DURATION_MS.slow / 1000,
  deliberate: MOTION_DURATION_MS.deliberate / 1000,
} as const;

/** Curva padrao (espelho de `--ease-standard`), formato cubic-bezier. */
export const MOTION_EASE_STANDARD: [number, number, number, number] = [
  0.4, 0, 0.2, 1,
];

/** Presets de transicao prontos para framer-motion. */
export const MOTION_TRANSITION = {
  fast: { duration: MOTION_DURATION_S.fast, ease: MOTION_EASE_STANDARD },
  normal: { duration: MOTION_DURATION_S.normal, ease: MOTION_EASE_STANDARD },
  slow: { duration: MOTION_DURATION_S.slow, ease: MOTION_EASE_STANDARD },
  deliberate: {
    duration: MOTION_DURATION_S.deliberate,
    ease: MOTION_EASE_STANDARD,
  },
} as const;

export type MotionDurationName = keyof typeof MOTION_DURATION_MS;

/**
 * Escala expressiva (entrada de conteudo), em milissegundos.
 * Valores exatos dos literais migrados: compact 0.35s (entrada enxuta),
 * standard 0.4s (entrada padrao, o valor dominante), soft 0.45s (fade de
 * landing de gastronomia) e extended 0.6s (hero e spring de selecao).
 * Nao usar para feedback de interacao: isso e `MOTION_DURATION_MS`.
 */
export const MOTION_EXPRESSIVE_DURATION_MS = {
  compact: 350,
  standard: 400,
  soft: 450,
  extended: 600,
} as const;

/** Mesma escala expressiva em segundos, formato do framer-motion. */
export const MOTION_EXPRESSIVE_DURATION_S = {
  compact: MOTION_EXPRESSIVE_DURATION_MS.compact / 1000,
  standard: MOTION_EXPRESSIVE_DURATION_MS.standard / 1000,
  soft: MOTION_EXPRESSIVE_DURATION_MS.soft / 1000,
  extended: MOTION_EXPRESSIVE_DURATION_MS.extended / 1000,
} as const;

export type MotionExpressiveDurationName =
  keyof typeof MOTION_EXPRESSIVE_DURATION_MS;
