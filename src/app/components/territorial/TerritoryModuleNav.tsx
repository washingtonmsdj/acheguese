import type { ComponentType } from "react";
import { Link } from "react-router-dom";

export interface TerritoryModuleNavItem {
  id: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
  href: string;
}

export interface TerritoryModuleNavProps {
  items: readonly TerritoryModuleNavItem[];
  activeModule: string;
}

const ACTIVE_MVP_NAV_IDS = ["business", "map", "nearby", "search"] as const;

export function TerritoryModuleNav({ items, activeModule }: TerritoryModuleNavProps) {
  const activeItems = ACTIVE_MVP_NAV_IDS.flatMap((id) =>
    items.filter((item) => item.id === id),
  );

  return (
    <nav className="tmh-nav" aria-label="Atalhos do território">
      {activeItems.map(({ icon: Icon, ...item }) => (
        <Link
          className={`tmh-nav__item${item.id === activeModule ? " tmh-nav__item--active" : ""}`}
          to={item.href}
          key={item.id}
          aria-current={item.id === activeModule ? "page" : undefined}
        >
          <Icon aria-hidden="true" />
          {item.label}
        </Link>
      ))}
    </nav>
  );
}
