import type { FormEvent, ReactNode } from "react";
import { Link } from "react-router-dom";
import { MapPin, Menu, Search } from "lucide-react";
import { AUTH_PATHS } from "@/core/auth/constants/authFlow";
import { AchegueMark } from "@/shared/components/branding/AchegueMark";
import { AccessibilityTrigger } from "@/shared/components/accessibility/AccessibilityTrigger";
import "@/app/pages/TerritoryPortalPage.css";

export function BrandMark() {
  return (
    <span className="pt-brand-mark" aria-hidden="true">
      <AchegueMark />
    </span>
  );
}

interface PublicBrandHeaderProps {
  urls: { nearby: string; business: string; map: string; search: string };
  /** Território a que o sistema pertence. Não é um seletor: não há outro escopo. */
  scopeLabel?: string;
  accountHref?: string;
  onSearchSubmit?: (event: FormEvent<HTMLFormElement>) => void;
  /** Atalhos de quem está na conta. Com eles, a conta fica na barra de abas. */
  tools?: ReactNode;
}

/** Shared public brand/navigation surface; callers supply their browsing context. */
export function PublicBrandHeader({
  urls,
  scopeLabel,
  accountHref,
  onSearchSubmit,
  tools,
}: PublicBrandHeaderProps) {
  return (
    <header className="pt-header">
      <div className="pt-container pt-header-inner">
        <Link className="pt-brand" to="/" aria-label="Achegue-se — início">
          <BrandMark />
          <strong>achegue-se</strong>
        </Link>
        {scopeLabel ? (
          <Link className="pt-location" to={urls.map} title={`Ver ${scopeLabel} no mapa`}>
            <MapPin aria-hidden="true" />
            {scopeLabel}
          </Link>
        ) : null}
        <form
          className="pt-search"
          action={urls.search}
          onSubmit={onSearchSubmit}
          role="search"
        >
          <Search aria-hidden="true" />
          <input
            name="q"
            aria-label="Buscar empresas e lugares"
            placeholder="Buscar empresas e lugares"
          />
        </form>
        <nav aria-label="Navegação principal">
          <Link to={urls.business}>Empresas</Link>
          <Link to="/como-funciona">Como funciona</Link>
          <AccessibilityTrigger />
        </nav>
        {tools ? <div className="pt-tools">{tools}</div> : null}
        <Link className="pt-login" to={accountHref ?? AUTH_PATHS.login}>
          {accountHref ? "Minha conta" : "Entrar"}
        </Link>
        <details className="pt-mobile-menu">
          <summary aria-label="Abrir menu">
            <Menu aria-hidden="true" />
          </summary>
          <nav aria-label="Menu principal">
            <Link to={urls.business}>Empresas</Link>
            <Link to={urls.map}>Mapa do território</Link>
            <Link to={urls.nearby}>Perto de mim</Link>
            <Link to={urls.search}>Busca</Link>
            <Link to="/como-funciona">Como funciona</Link>
            <AccessibilityTrigger />
          </nav>
        </details>
      </div>
    </header>
  );
}
