import type { AnchorHTMLAttributes, ReactNode } from "react";
import { Link } from "react-router-dom";

/** Link interno usa o roteador (sem recarregar a página); externo/âncora usa <a>. */
export function SmartLink({
  href,
  children,
  ...rest
}: { href: string; children: ReactNode } & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href">) {
  if (href.startsWith("/") && !href.startsWith("//")) {
    return (
      <Link to={href} {...rest}>
        {children}
      </Link>
    );
  }
  return (
    <a href={href} {...rest}>
      {children}
    </a>
  );
}

function Icon({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" className={className}>
      {children}
    </svg>
  );
}

export function BrandMark() {
  return (
    <svg className="nh-brand-mark" viewBox="0 0 42 42" aria-hidden="true">
      <path d="M5 7.5C5 5.6 6.6 4 8.5 4h10v14.5H5v-11Z" />
      <path d="M23.5 4h10C35.4 4 37 5.6 37 7.5v11H23.5V4Z" />
      <path d="M5 23.5h13.5V38h-10A3.5 3.5 0 0 1 5 34.5v-11Z" />
      <path d="M23.5 23.5H37v11a3.5 3.5 0 0 1-3.5 3.5h-10V23.5Z" />
      <circle cx="21" cy="21" r="6.2" />
    </svg>
  );
}

export const ArrowIcon = () => (
  <Icon><path d="M5 12h13.5M13.5 6.5 19 12l-5.5 5.5" /></Icon>
);
export const PinIcon = () => (
  <Icon><path d="M20 10.2c0 5.3-8 11.3-8 11.3S4 15.5 4 10.2a8 8 0 1 1 16 0Z" /><circle cx="12" cy="10" r="2.25" /></Icon>
);
export const MapIcon = () => (
  <Icon><path d="m3.5 6 5.5-3 6 3 5.5-3v15L15 21l-6-3-5.5 3V6Z" /><path d="M9 3v15M15 6v15" /></Icon>
);
export const SearchIcon = () => (
  <Icon><circle cx="10.5" cy="10.5" r="6.5" /><path d="m15.5 15.5 5 5" /></Icon>
);

/** Link "ver todos" que leva à página da área. */
export function SeeAll({ to, children }: { to: string; children: ReactNode }) {
  return (
    <div className="nh-see-all-row">
      <Link className="nh-see-all" to={to}>
        {children}
        <ArrowIcon />
      </Link>
    </div>
  );
}
