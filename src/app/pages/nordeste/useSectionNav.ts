import { useEffect, useState, type RefObject } from "react";

/**
 * Navegação da home: descobre a seção visível (para marcar o menu), mede o progresso
 * de leitura (variável CSS --nh-scroll no elemento raiz), diz quando mostrar o
 * botão de voltar ao topo e, no celular, quando recolher o cabeçalho (rolando para
 * baixo some; rolando para cima volta). Um único listener de rolagem, limitado por
 * requestAnimationFrame.
 */
export function useSectionNav(ids: readonly string[], rootRef: RefObject<HTMLElement | null>) {
  const [active, setActive] = useState<string | null>(null);
  const [showTop, setShowTop] = useState(false);
  const [hideHeader, setHideHeader] = useState(false);

  useEffect(() => {
    let raf = 0;
    let lastY = window.scrollY;
    const narrow = window.matchMedia?.("(max-width: 760px)");
    const update = () => {
      raf = 0;
      const offset = 140;
      let current: string | null = null;
      for (const id of ids) {
        const el = document.getElementById(id);
        if (!el) continue;
        const r = el.getBoundingClientRect();
        if (r.top - offset <= 0) current = r.bottom - offset > 0 ? id : null;
      }
      const doc = document.documentElement;
      const max = doc.scrollHeight - window.innerHeight;
      const progress = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
      rootRef.current?.style.setProperty("--nh-scroll", progress.toFixed(4));
      setActive((prev) => (prev === current ? prev : current));
      /* no celular o botão flutuante só aparece ao rolar para cima: lendo para baixo, ele não cobre o conteúdo */
      const y = window.scrollY;
      const far = y > window.innerHeight * 0.9;
      const delta = y - lastY;
      lastY = y;
      setShowTop((prev) => {
        if (!far) return false;
        if (!narrow?.matches) return true;
        if (delta > 4) return false;
        if (delta < -4) return true;
        return prev;
      });
      /* cabeçalho: no topo sempre visível; no celular some ao descer e volta ao subir */
      setHideHeader((prev) => {
        if (!narrow?.matches || y < 160) return false;
        if (delta > 6) return true;
        if (delta < -6) return false;
        return prev;
      });
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [ids, rootRef]);

  return { active, showTop, hideHeader };
}
