import { useEffect, type RefObject } from "react";

/**
 * Entrada suave de títulos de seção e blocos ao rolar. Só liga com JS e sem
 * prefers-reduced-motion; sem isso, tudo aparece normalmente.
 */
export function useReveal(rootRef: RefObject<HTMLElement | null>, selector: string, key?: string) {
  useEffect(() => {
    const root = rootRef.current;
    if (!root || !("IntersectionObserver" in window)) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const targets = Array.from(root.querySelectorAll<HTMLElement>(selector));
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (e.isIntersecting) {
            e.target.classList.add("is-in");
            io.unobserve(e.target);
          }
        });
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.12 },
    );
    targets.forEach((t) => {
      const r = t.getBoundingClientRect();
      if (r.top < window.innerHeight && r.bottom > 0) t.classList.add("is-in");
      else io.observe(t);
    });
    root.classList.add("nh-reveal-on");
    return () => io.disconnect();
  }, [rootRef, selector, key]);
}
