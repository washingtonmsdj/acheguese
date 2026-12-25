import { useEffect, useRef, type ReactNode } from "react";

import { scrollBehavior } from "@/shared/components/motion/reducedMotion";
import "@/modules/business/styles/businessWorkspace.css";

/**
 * Seções do painel: abas que correm de lado no celular, lista fixa no
 * computador. A aba aberta sempre fica à vista.
 */
export function BusinessDashboardNavigation({
  children,
  activeKey,
}: {
  children: ReactNode;
  activeKey?: string;
}) {
  const navigationRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const navigation = navigationRef.current;
    const active = navigation?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!navigation || !active || navigation.scrollWidth <= navigation.clientWidth) return;
    navigation.scrollTo({
      left: Math.max(0, active.offsetLeft - (navigation.clientWidth - active.offsetWidth) / 2),
      behavior: scrollBehavior(),
    });
  }, [activeKey]);

  return (
    <nav ref={navigationRef} aria-label="Seções da empresa" className="business-dashboard-nav">
      {children}
    </nav>
  );
}
