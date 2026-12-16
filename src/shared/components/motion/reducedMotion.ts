/**
 * SSOT da preferencia de movimento reduzido para rolagem programatica.
 *
 * O CSS global (accessibility-core.css) ja neutraliza animacao,
 * transicao e `scroll-behavior` CSS sob `prefers-reduced-motion`.
 * O que CSS nenhum alcanca e o `behavior: "smooth"` explicito em
 * `scrollIntoView`/`scrollTo`/`scrollBy`: o comportamento explicito
 * vence o `scroll-behavior: auto !important` da media query, entao
 * cada sitio que declara "smooth" na mao ignora a preferencia.
 *
 * Regra: rolagem programatica usa `scrollBehavior()` — nunca o
 * literal "smooth". O guard `motion-scroll-reduced` reprova literal
 * novo fora deste arquivo.
 *
 * Sem React e sem framer-motion de proposito: pode ser importado por
 * qualquer superficie, inclusive o shell publico enxuto, sem puxar
 * chunk de animacao. A preferencia e lida a cada chamada, entao
 * trocar a configuracao do sistema vale na proxima rolagem, sem
 * recarregar (diferente do MotionConfig, que le na montagem).
 */
export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function scrollBehavior(): ScrollBehavior {
  return prefersReducedMotion() ? "auto" : "smooth";
}
