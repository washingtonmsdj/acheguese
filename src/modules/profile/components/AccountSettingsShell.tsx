import type { ReactNode } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  Accessibility,
  ArrowLeft,
  Heart,
  Home,
  KeyRound,
  LockKeyhole,
  MapPin,
  Shield,
  SlidersHorizontal,
  UserRound,
  type LucideIcon,
} from "lucide-react";

import { useMultiProfileContext } from "@/core/profiles/contexts/multi-profile-runtime-context";
import { resolveSafeProfileAvatarUrl } from "@/core/profiles/utils/profileVisibility";
import { ACCOUNT_PATHS } from "@/core/routing/config/account";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@/shared/components/ui/avatar";
import { cn } from "@/shared/utils/cn";

interface SettingsNavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  exact?: boolean;
  hashes?: readonly string[];
  excludeHashes?: readonly string[];
  search?: string;
  excludeSearch?: string;
  dividerBefore?: boolean;
  extraPaths?: readonly string[];
}

const settingsItems: readonly SettingsNavItem[] = [
  { label: "Visão geral", href: ACCOUNT_PATHS.home, icon: Home, exact: true, excludeSearch: "?section=profiles" },
  { label: "Dados de acesso", href: ACCOUNT_PATHS.access, icon: KeyRound, hashes: ["#acesso", "#email"] },
  { label: "Segurança", href: ACCOUNT_PATHS.security, icon: LockKeyhole, exact: true, excludeHashes: ["#acesso", "#email"] },
  { label: "Privacidade e dados", href: ACCOUNT_PATHS.privacy, icon: Shield, exact: true },
  { label: "Meus favoritos", href: ACCOUNT_PATHS.favorites, icon: Heart, exact: true },
  { label: "Meus perfis", href: ACCOUNT_PATHS.profiles, icon: UserRound, exact: true, search: "?section=profiles" },
  {
    label: "Preferências",
    href: ACCOUNT_PATHS.preferences,
    icon: SlidersHorizontal,
    exact: true,
    excludeHashes: ["#acessibilidade"],
    dividerBefore: true,
    extraPaths: [ACCOUNT_PATHS.profileSettings],
  },
  { label: "Endereços e território", href: ACCOUNT_PATHS.addresses, icon: MapPin, exact: true },
  { label: "Acessibilidade", href: ACCOUNT_PATHS.accessibility, icon: Accessibility, hashes: ["#acessibilidade"] },
];

function matchesSearchConstraint(locationSearch: string, constraint: string): boolean {
  const current = new URLSearchParams(locationSearch);
  const expected = new URLSearchParams(constraint.startsWith("?") ? constraint.slice(1) : constraint);
  for (const [key, value] of expected.entries()) {
    if (current.get(key) !== value) return false;
  }
  return true;
}

function isActive(
  pathname: string,
  locationHash: string,
  locationSearch: string,
  href: string,
  exact?: boolean,
  hashes?: readonly string[],
  excludeHashes?: readonly string[],
  search?: string,
  excludeSearch?: string,
  extraPaths?: readonly string[],
) {
  const target = href.split("?")[0].split("#")[0];
  const pathMatches =
    Boolean(extraPaths?.includes(pathname)) ||
    (exact ? pathname === target : pathname.startsWith(target));
  if (!pathMatches) return false;
  if (hashes && !hashes.includes(locationHash)) return false;
  if (excludeHashes?.includes(locationHash)) return false;
  if (search && !matchesSearchConstraint(locationSearch, search)) return false;
  if (excludeSearch && matchesSearchConstraint(locationSearch, excludeSearch)) return false;
  return true;
}

function resolveDefaultBackTarget(pathname: string, hash: string): string {
  if (pathname === ACCOUNT_PATHS.home) {
    return "/";
  }
  if (pathname === ACCOUNT_PATHS.security && hash === "#email") {
    return ACCOUNT_PATHS.access;
  }
  if (pathname === ACCOUNT_PATHS.security && ["#senha", "#mfa"].includes(hash)) {
    return ACCOUNT_PATHS.security;
  }
  if (pathname === ACCOUNT_PATHS.privacy && hash) {
    return ACCOUNT_PATHS.privacy;
  }
  if (pathname === ACCOUNT_PATHS.preferences && hash === "#acessibilidade") {
    return ACCOUNT_PATHS.preferences;
  }
  if (pathname === ACCOUNT_PATHS.profileSettings) {
    return ACCOUNT_PATHS.preferences;
  }
  return ACCOUNT_PATHS.home;
}

function resolveBackLabel(target: string): string {
  if (target === ACCOUNT_PATHS.access) return "Voltar para Dados de acesso";
  if (target === ACCOUNT_PATHS.security) return "Voltar para Segurança";
  if (target === ACCOUNT_PATHS.privacy) return "Voltar para Privacidade e dados";
  if (target === ACCOUNT_PATHS.preferences) return "Voltar para Preferências";
  return "Voltar para Minha conta";
}

function getInitials(name?: string | null): string {
  if (!name) return "U";
  return name
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

export function AccountSettingsShell({
  children,
  title,
  description,
  mobileTitle,
  desktopTitle,
  mobileDescription,
  desktopDescription,
  eyebrow = "Minha conta",
  showBack = true,
  backTo,
  hideMobileHeading = false,
}: {
  children: ReactNode;
  title: string;
  description?: string;
  mobileTitle?: string;
  desktopTitle?: string;
  mobileDescription?: string;
  desktopDescription?: string;
  eyebrow?: string;
  showBack?: boolean;
  backTo?: string;
  hideMobileHeading?: boolean;
}) {
  const location = useLocation();
  const navigate = useNavigate();
  const { activeProfile, loading: profilesLoading } = useMultiProfileContext();
  const activeProfileName = activeProfile?.display_name?.trim() || "Minha conta";
  const resolvedBackTo = backTo ?? resolveDefaultBackTarget(location.pathname, location.hash);
  const backLabel = resolveBackLabel(resolvedBackTo);
  const hasMobileAccountNav = location.pathname === ACCOUNT_PATHS.home;
  const resolvedMobileTitle = mobileTitle ?? title;
  const resolvedDesktopTitle = desktopTitle ?? title;
  const resolvedMobileDescription = mobileDescription ?? description;
  const resolvedDesktopDescription = desktopDescription ?? description;
  const showDedicatedMobileEyebrow = eyebrow !== "Minha conta";

  return (
    <div className="territory-vivo min-h-[100dvh] bg-territory-canvas text-territory-ink">
      <div className="mx-auto flex min-h-[100dvh] w-full max-w-[1536px] bg-territory-surface lg:border-x lg:border-territory-border">
        <aside className="hidden w-[220px] shrink-0 bg-[hsl(var(--territory-brand))] px-3 py-5 text-white lg:sticky lg:top-0 lg:block lg:h-[100dvh] lg:overflow-y-auto xl:w-[224px]">
          <Link
            to="/"
            className="mb-8 inline-flex px-3 font-heading text-[1.55rem] font-bold tracking-[-0.06em] text-white"
            aria-label="Achegue-se — início"
          >
            achegue-se<span className="text-territory-sun">.</span>
          </Link>
          <nav aria-label="Configurações da conta" className="space-y-1">
            {settingsItems.map(({ label, href, icon: Icon, exact, hashes, excludeHashes, search, excludeSearch, dividerBefore, extraPaths }) => {
              const active = isActive(
                location.pathname,
                location.hash,
                location.search,
                href,
                exact,
                hashes,
                excludeHashes,
                search,
                excludeSearch,
                extraPaths,
              );
              return (
                <div key={label} className={dividerBefore ? "mt-3 border-t border-white/15 pt-3" : undefined}>
                  <Link
                    to={href}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "relative flex min-h-11 items-center gap-3 rounded-lg px-3 text-[0.82rem] font-medium text-white/90 transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-territory-sun",
                      active && "bg-white/15 font-semibold text-white",
                    )}
                  >
                    {active ? (
                      <span className="absolute inset-y-2 left-0 w-1 rounded-r-full bg-territory-sun" aria-hidden="true" />
                    ) : null}
                    <Icon className={cn("h-[18px] w-[18px] shrink-0", active && "text-territory-sun")} aria-hidden="true" />
                    <span>{label}</span>
                  </Link>
                </div>
              );
            })}
          </nav>
        </aside>

        <div className="min-w-0 flex-1 bg-territory-canvas">
          <header className="hidden h-16 items-center justify-end border-b border-territory-border bg-territory-surface px-6 lg:sticky lg:top-0 lg:z-20 lg:flex xl:px-8">
            <Link
              to={ACCOUNT_PATHS.profiles}
              className="flex min-h-11 max-w-xs items-center gap-2 rounded-full px-2 text-sm font-semibold text-territory-ink hover:bg-territory-raised focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-territory-brand"
              aria-label={`Abrir Meus perfis${activeProfile ? ` — perfil ativo ${activeProfileName}` : ""}`}
            >
              <Avatar className="h-8 w-8 border border-territory-border bg-territory-raised">
                <AvatarImage src={resolveSafeProfileAvatarUrl(activeProfile?.avatar_url)} alt="" />
                <AvatarFallback className="bg-territory-brand/10 text-xs font-bold text-territory-brand">
                  {profilesLoading ? "…" : getInitials(activeProfileName)}
                </AvatarFallback>
              </Avatar>
              <span className="max-w-48 truncate">{profilesLoading ? "Carregando perfil..." : activeProfileName}</span>
            </Link>
          </header>

          <div className="sticky top-0 z-30 flex min-h-[calc(3.5rem+env(safe-area-inset-top))] items-end justify-center border-b border-territory-border bg-territory-surface/95 px-4 pb-2 pt-[calc(env(safe-area-inset-top)+0.5rem)] backdrop-blur lg:hidden">
            {showBack ? (
              <button
                type="button"
                aria-label={backLabel}
                onClick={() => navigate(resolvedBackTo)}
                className="absolute bottom-1 left-2 flex h-11 w-11 items-center justify-center rounded-full text-territory-ink hover:bg-territory-raised focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-territory-brand"
              >
                <ArrowLeft className="h-5 w-5" aria-hidden="true" />
              </button>
            ) : null}
            <Link
              to="/"
              aria-label="Achegue-se — início"
              className="flex min-h-11 items-center font-heading text-[1.35rem] font-bold tracking-[-0.06em] text-territory-brand"
            >
              achegue-se<span className="text-territory-sun">.</span>
            </Link>
          </div>

          <main id="main-content" tabIndex={-1} className="focus:outline-none">
            <div
              className={cn(
                "mx-auto w-full max-w-[1100px] px-4 pt-4 sm:px-6 sm:pb-12 sm:pt-6 lg:px-7 xl:px-8",
                hasMobileAccountNav
                  ? "pb-[calc(env(safe-area-inset-bottom)+6rem)]"
                  : "pb-[calc(env(safe-area-inset-bottom)+2rem)]",
              )}
            >
              <div className={cn("mb-4 sm:mb-6", hideMobileHeading && "hidden lg:block")}>
                {showDedicatedMobileEyebrow ? (
                  <p className="mb-2 text-sm font-medium text-territory-ink lg:hidden">{eyebrow}</p>
                ) : null}
                <p className="hidden text-[0.72rem] font-semibold text-territory-brand lg:block">{eyebrow}</p>
                <h1 className="font-heading text-[1.72rem] font-bold leading-tight tracking-[-0.04em] text-territory-ink sm:text-3xl lg:mt-1">
                  <span className="lg:hidden">{resolvedMobileTitle}</span>
                  <span className="hidden lg:inline">{resolvedDesktopTitle}</span>
                </h1>
                {resolvedMobileDescription || resolvedDesktopDescription ? (
                  <p className="mt-1 text-sm leading-5 text-territory-muted sm:text-[0.95rem]">
                    {resolvedMobileDescription ? <span className="lg:hidden">{resolvedMobileDescription}</span> : null}
                    {resolvedDesktopDescription ? <span className="hidden lg:inline">{resolvedDesktopDescription}</span> : null}
                  </p>
                ) : null}
              </div>
              {children}
            </div>
          </main>
        </div>
      </div>
    </div>
  );
}
