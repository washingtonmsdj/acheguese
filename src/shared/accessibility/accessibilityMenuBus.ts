/**
 * Pedido de abertura do painel de acessibilidade. O painel e carregado sob
 * demanda; um pedido feito antes disso fica guardado ate ele montar.
 */
type OpenListener = (opener: HTMLElement) => void;

let listener: OpenListener | null = null;
let pendingOpener: HTMLElement | null = null;

export function openAccessibilityMenu(opener: HTMLElement): void {
  if (listener) listener(opener);
  else pendingOpener = opener;
}

export function subscribeAccessibilityMenuOpen(next: OpenListener): () => void {
  listener = next;
  if (pendingOpener) {
    const opener = pendingOpener;
    pendingOpener = null;
    next(opener);
  }
  return () => {
    if (listener === next) listener = null;
  };
}
