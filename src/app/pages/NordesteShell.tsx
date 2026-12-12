import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { AUTH_PATHS } from "@/core/auth/constants/authFlow";
import { ACCOUNT_PATHS } from "@/core/routing/config/account";
import { LAUNCH_CITY_PATH, LAUNCH_URLS } from "@/core/routing/config/territory";
import { PRIVACY_POLICY_PATH } from "@/shared/constants/legal";
import { useTheme } from "@/shared/hooks/useTheme";
import { ArrowIcon, BrandMark, SmartLink } from "./NordesteUi";
import { areaPath, NORDESTE_HOME, type AreaSlug } from "./nordeste/areas";
import { CITY, COMMUNITY_NAME, STATE } from "./nordeste/territoryMeta";
import { useIsAuthenticated } from "./nordeste/useIsAuthenticated";
import { useFavorites } from "./nordeste/useFavorites";
import { useReveal } from "./nordeste/useReveal";
import { useSectionNav } from "./nordeste/useSectionNav";
import "./NordesteHomePage.css";

export type ShellCurrent = AreaSlug | "inicio";

const NAV_AREAS: readonly AreaSlug[] = ["servicos", "comercio", "gastronomia", "agenda", "cultura", "oportunidades"];
const NAV_LABELS: Record<AreaSlug, string> = {
  servicos: "Serviços",
  comercio: "Comércio",
  gastronomia: "Gastronomia",
  agenda: "Agenda",
  cultura: "Cultura",
  populacao: "População",
  oportunidades: "Oportunidades",
};

const TABBAR = [
  { id: "inicio", label: "Início", to: NORDESTE_HOME, icon: "M3 11 12 4l9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" },
  { id: "comercio", label: "Comércio", to: areaPath("comercio"), icon: "M4 9h16l-1-5H5zM5 9v11h14V9M9 20v-6h6v6" },
  { id: "gastronomia", label: "Comer", to: areaPath("gastronomia"), icon: "M7 3v8a2 2 0 0 0 2 2v8M11 3v8M15 3c2 0 3 2 3 5s-1 5-3 5v8" },
  { id: "agenda", label: "Agenda", to: areaPath("agenda"), icon: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4" },
  { id: "servicos", label: "Serviços", to: areaPath("servicos"), icon: "M12 21s-7-4.5-7-11a7 7 0 0 1 14 0c0 6.5-7 11-7 11zM12 7v6M9 10h6" },
] as const;

const NO_SECTIONS: readonly string[] = [];
const REVEAL = ".nh-section-head, .nh-bento-tile, .nh-community-copy, .nh-manifesto-inner, .nh-area-card";

function scrollToTop() {
  const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
}

/** Esqueleto comum da home e das páginas de área: cabeçalho, menu, barras e rodapé. */
export function NordesteShell({ current, crumb, children }: { current: ShellCurrent; crumb?: string; children: ReactNode }) {
  const pageRef = useRef<HTMLDivElement>(null);
  const navRef = useRef<HTMLElement>(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const { pathname, hash } = useLocation();
  const { showTop, hideHeader } = useSectionNav(NO_SECTIONS, pageRef);
  /* foco de teclado dentro do cabeçalho o mantém visível */
  const [headerFocused, setHeaderFocused] = useState(false);
  const headerHidden = hideHeader && !mobileNavOpen && !headerFocused;
  useReveal(pageRef, REVEAL, pathname);
  const isAuthenticated = useIsAuthenticated();
  const { theme, toggleTheme } = useTheme();
  const { saved } = useFavorites();

  /* nova página começa do topo (exceto quando o link aponta para uma âncora) */
  useEffect(() => {
    if (!hash) window.scrollTo(0, 0);
  }, [pathname, hash]);

  /* no celular, o menu rola até o link da área atual */
  useEffect(() => {
    const nav = navRef.current;
    if (!nav || nav.scrollWidth <= nav.clientWidth) return;
    const link = nav.querySelector<HTMLElement>('[aria-current="page"]');
    if (!link) {
      nav.scrollTo({ left: 0 });
      return;
    }
    /* para sempre no começo de uma aba inteira (nunca deixa palavra cortada na borda esquerda):
       tenta alinhar a aba ativa; se o menu acabar antes, encosta na aba mais próxima que cabe */
    const pad = parseFloat(getComputedStyle(nav).paddingLeft) || 0;
    const base = nav.getBoundingClientRect().left - nav.scrollLeft + pad;
    const starts = Array.from(nav.children as HTMLCollectionOf<HTMLElement>).map((a) => a.getBoundingClientRect().left - base);
    const max = nav.scrollWidth - nav.clientWidth;
    const wanted = Math.min(link.getBoundingClientRect().left - base, max);
    const snap = Math.max(0, ...starts.filter((x) => x <= wanted + 1));
    nav.scrollTo({ left: snap });
  }, [current]);

  const accountHref = isAuthenticated ? ACCOUNT_PATHS.home : AUTH_PATHS.login;
  const accountLabel = isAuthenticated ? "Minha conta" : "Entrar";

  return (
    <div className="nh-page" ref={pageRef} data-header={headerHidden ? "hidden" : undefined}>
      <a href="#conteudo" className="nh-skip">Pular para o conteúdo principal</a>

      <header
        className={`nh-header${current === "gastronomia" ? " nh-header--gastronomia" : ""}`}
        onFocus={() => setHeaderFocused(true)}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setHeaderFocused(false);
        }}
      >
        <div className="nh-topbar">
          <div className="nh-container nh-topbar-inner">
            <nav className="nh-crumbs" aria-label="Você está em">
              <ol>
                <li><SmartLink href={LAUNCH_CITY_PATH}>{CITY}, {STATE}</SmartLink></li>
                {crumb ? (
                  <>
                    <li><Link to={NORDESTE_HOME}>{COMMUNITY_NAME}</Link></li>
                    <li aria-current="page">{crumb}</li>
                  </>
                ) : (
                  <li aria-current="page">{COMMUNITY_NAME}</li>
                )}
              </ol>
            </nav>
            <SmartLink href={ACCOUNT_PATHS.accessibility} className="nh-topbar-link">Acessibilidade</SmartLink>
          </div>
        </div>

        <div className="nh-container nh-header-inner">
          <Link to={NORDESTE_HOME} className="nh-brand" aria-label="Achegue-se — início do Complexo">
            <BrandMark />
            <span>achegue-se<span className="nh-brand-dot">.</span></span>
          </Link>

          <nav className={`nh-header-nav${mobileNavOpen ? " is-expanded" : ""}`} aria-label="Navegação principal" ref={navRef}>
            {NAV_AREAS.map((slug) => (
              <Link
                key={slug}
                to={areaPath(slug)}
                className={current === slug ? "is-active" : undefined}
                aria-current={current === slug ? "page" : undefined}
                onClick={() => setMobileNavOpen(false)}
              >
                {NAV_LABELS[slug]}
              </Link>
            ))}
            <SmartLink href={LAUNCH_URLS.map} onClick={() => setMobileNavOpen(false)}>Mapa</SmartLink>
          </nav>

          <div className="nh-header-cta">
            {current === "gastronomia" ? (
              <div className="nh-header-tools">
                <Link
                  className="nh-header-tool"
                  to={{ pathname: areaPath("gastronomia"), hash: "#nh-fd-search" }}
                  aria-label="Buscar na gastronomia"
                  title="Buscar"
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.8" cy="10.8" r="6.5" /><path d="m16 16 4.5 4.5" /></svg>
                </Link>
                <Link
                  className="nh-header-tool nh-header-tool--saved"
                  to={{ pathname: areaPath("gastronomia"), search: "?salvos=1", hash: "#gastronomia" }}
                  aria-label={`Ver lugares salvos${saved.length ? `, ${saved.length}` : ""}`}
                  title="Lugares salvos"
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4.5A2.5 2.5 0 0 1 8.5 2h7A2.5 2.5 0 0 1 18 4.5V21l-6-4-6 4z" /></svg>
                  {saved.length ? <span>{saved.length > 9 ? "9+" : saved.length}</span> : null}
                </Link>
                <button
                  type="button"
                  className="nh-header-tool nh-header-menu"
                  aria-label={mobileNavOpen ? "Fechar menu de navegação" : "Abrir menu de navegação"}
                  aria-expanded={mobileNavOpen}
                  onClick={() => setMobileNavOpen((open) => !open)}
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d={mobileNavOpen ? "M6 6l12 12M18 6 6 18" : "M3 6h18M3 12h18M3 18h18"} /></svg>
                </button>
              </div>
            ) : null}
            <button
              type="button"
              className="nh-theme-toggle"
              onClick={toggleTheme}
              aria-pressed={theme === "dark"}
              aria-label={theme === "dark" ? "Usar tema claro" : "Usar tema escuro"}
              title={theme === "dark" ? "Usar tema claro" : "Usar tema escuro"}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                {theme === "dark" ? (
                  <>
                    <circle cx="12" cy="12" r="4" />
                    <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
                  </>
                ) : (
                  <path d="M20.5 14.5A8.5 8.5 0 1 1 9.5 3.5a7 7 0 1 0 11 11Z" />
                )}
              </svg>
            </button>
            <SmartLink className="nh-btn-primary" href={accountHref}>
              {accountLabel}
              <ArrowIcon />
            </SmartLink>
          </div>
        </div>
        <span className="nh-progress" aria-hidden="true" />
      </header>

      <main id="conteudo" tabIndex={-1}>{children}</main>

      <button
        type="button"
        className={`nh-backtop${showTop ? " is-shown" : ""}`}
        onClick={scrollToTop}
        aria-label="Voltar ao topo da página"
        tabIndex={showTop ? 0 : -1}
        aria-hidden={!showTop}
      >
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7" /></svg>
      </button>

      <nav className="nh-tabbar" aria-label="Atalhos do portal">
        {TABBAR.map((t) => {
          const isActive = current === t.id;
          return (
            <Link
              key={t.id}
              to={t.to}
              className={`nh-tab${isActive ? " is-active" : ""}`}
              aria-current={isActive ? "page" : undefined}
              onClick={isActive ? (e) => { e.preventDefault(); scrollToTop(); } : undefined}
            >
              <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d={t.icon} />
              </svg>
              <span>{t.label}</span>
            </Link>
          );
        })}
      </nav>

      <footer className="nh-footer">
        <div className="nh-container nh-footer-grid">
          <div>
            <Link to={NORDESTE_HOME} className="nh-brand nh-footer-brand" aria-label="Achegue-se — início do Complexo">
              <BrandMark />
              <span>achegue-se<span className="nh-brand-dot">.</span></span>
            </Link>
            <p className="nh-footer-tagline">A cidade acontece quando a gente se encontra.</p>
          </div>

          <div>
            <p className="nh-footer-heading">O Complexo</p>
            <nav className="nh-footer-links" aria-label="Áreas do Complexo">
              <Link to={areaPath("comercio")}>Comércio</Link>
              <Link to={areaPath("gastronomia")}>Gastronomia</Link>
              <Link to={areaPath("servicos")}>Serviços</Link>
              <Link to={areaPath("agenda")}>Agenda</Link>
              <Link to={areaPath("cultura")}>Cultura</Link>
              <Link to={areaPath("populacao")}>População</Link>
              <Link to={areaPath("oportunidades")}>Oportunidades</Link>
            </nav>
          </div>

          <div>
            <p className="nh-footer-heading">Achegue-se</p>
            <nav className="nh-footer-links" aria-label="Links institucionais">
              <SmartLink href={LAUNCH_URLS.map}>Mapa</SmartLink>
              <SmartLink href={LAUNCH_URLS.nearby}>Perto de mim</SmartLink>
              <SmartLink href="/sobre">Sobre</SmartLink>
              <SmartLink href="/contato">Contato</SmartLink>
              <SmartLink href={PRIVACY_POLICY_PATH}>Privacidade</SmartLink>
              <SmartLink href={ACCOUNT_PATHS.accessibility}>Acessibilidade</SmartLink>
            </nav>
          </div>

          <div className="nh-footer-place">
            Lançado no
            <strong>{COMMUNITY_NAME}</strong>
            {CITY} · {STATE}
          </div>
        </div>
      </footer>
    </div>
  );
}
