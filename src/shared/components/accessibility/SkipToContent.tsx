/**
 * Skip link global: um unico dono por superficie.
 *
 * O runtime completo monta este componente para todas as rotas; o runtime
 * publico enxuto monta so nas rotas publicas sem skip proprio (portal do
 * Nordeste e pre-lancamento tem ancora propria). Paginas nao devem declarar
 * outra ancora "pular para o conteudo": se o alvo nao e o `#main-content`
 * do layout, o `<main>` da pagina declara `data-skip-target` e este
 * componente foca nele.
 *
 * Sem dependencia de UI kit de proposito: o shell publico critico nao pode
 * pagar o bundle do Button so para o skip link.
 */
export function SkipToContent() {
  const skipToMain = () => {
    const target =
      document.querySelector<HTMLElement>("[data-skip-target]") ??
      document.getElementById("main-content") ??
      document.querySelector<HTMLElement>("main");
    if (!target) return;
    // Alvo programatico precisa ser focavel; paginas legadas com <main> sem
    // tabIndex nao podem deixar o foco preso no skip link.
    if (!target.hasAttribute("tabindex")) {
      target.setAttribute("tabindex", "-1");
    }
    const reduceMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth" });
  };

  return (
    <button
      type="button"
      onClick={skipToMain}
      className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-primary-foreground"
    >
      Pular para o conteúdo principal
    </button>
  );
}
