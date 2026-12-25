import { AchegueMark } from "@/shared/components/branding/AchegueMark";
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
  return <AchegueMark className="nh-brand-mark" />;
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
