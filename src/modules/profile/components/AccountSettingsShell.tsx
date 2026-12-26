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
import { AchegueMark } from "@/shared/components/branding/AchegueMark";
import { cn } from "@/shared/utils/cn";
import "@/modules/profile/styles/accountPages.css";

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
    <div data-accessibility-entry className="min-h-[100dvh] bg-territory-canvas text-territory-ink lg:flex">
      <aside className="hidden w-60 shrink-0 border-r border-territory-border px-4 py-5 lg:sticky lg:top-0 lg:block lg:h-[100dvh] lg:overflow-y-auto">
        <BrandLink className="mb-6 px-2" />
        <nav aria-label="Configurações da conta">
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
              <div key={label} className={dividerBefore ? "mt-2 border-t border-territory-border pt-2" : undefined}>
                <Link
                  to={href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex min-h-11 items-center gap-3 rounded-xl px-3 text-[0.9375rem] text-territory-muted-strong transition-colors hover:bg-territory-raised",
                    active && "bg-accent font-semibold text-accent-foreground hover:bg-accent",
                  )}
                >
                  <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
                  <span>{label}</span>
                </Link>
              </div>
            );
          })}
        </nav>
      </aside>

      <div className="min-w-0 flex-1">
        <header className="hidden h-16 items-center justify-end px-8 lg:flex">
          <Link
            to={ACCOUNT_PATHS.profiles}
            className="flex min-h-11 max-w-xs items-center gap-2 rounded-full px-2 font-medium hover:bg-territory-raised"
            aria-label={`Abrir Meus perfis${activeProfile ? ` — perfil ativo ${activeProfileName}` : ""}`}
          >
            <Avatar className="h-8 w-8">
              <AvatarImage src={resolveSafeProfileAvatarUrl(activeProfile?.avatar_url)} alt="" />
              <AvatarFallback className="bg-accent text-[0.8125rem] font-semibold text-accent-foreground">
                {profilesLoading ? "…" : getInitials(activeProfileName)}
              </AvatarFallback>
            </Avatar>
            <span className="max-w-48 truncate">{profilesLoading ? "Carregando perfil…" : activeProfileName}</span>
          </Link>
        </header>

        <div className="sticky top-0 z-30 flex h-[calc(3.5rem+env(safe-area-inset-top))] items-center justify-center bg-territory-canvas px-14 pt-[env(safe-area-inset-top)] lg:hidden">
          {showBack ? (
            <button
              type="button"
              aria-label={backLabel}
              onClick={() => navigate(resolvedBackTo)}
              className="absolute bottom-1.5 left-2 flex h-11 w-11 items-center justify-center rounded-full hover:bg-territory-raised"
            >
              <ArrowLeft className="h-6 w-6" aria-hidden="true" />
            </button>
          ) : null}
          <BrandLink />
        </div>

        <main id="main-content" tabIndex={-1} className="focus:outline-none">
          <div
            className={cn(
              "account-body mx-auto w-full max-w-[60rem] px-4 pt-3 sm:px-6 lg:px-8 lg:pt-2",
              hasMobileAccountNav
                ? "pb-[calc(env(safe-area-inset-bottom)+6rem)]"
                : "pb-[calc(env(safe-area-inset-bottom)+3rem)]",
            )}
          >
            <div className={cn("mb-5", hideMobileHeading && "hidden lg:block")}>
              {showDedicatedMobileEyebrow ? (
                <p className="mb-1 text-territory-muted-strong lg:hidden">{eyebrow}</p>
              ) : null}
              <h1 className="text-balance text-[1.75rem] font-semibold leading-tight tracking-[-0.02em]">
                <span className="lg:hidden">{resolvedMobileTitle}</span>
                <span className="hidden lg:inline">{resolvedDesktopTitle}</span>
              </h1>
              {resolvedMobileDescription || resolvedDesktopDescription ? (
                <p className="mt-1.5 max-w-2xl text-territory-muted-strong">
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
  );
}

function BrandLink({ className }: { className?: string }) {
  return (
    <Link
      to="/"
      aria-label="Achegue-se — início"
      className={cn(
        "inline-flex min-h-11 items-center gap-2 text-xl font-medium tracking-[-0.02em]",
        className,
      )}
    >
      <AchegueMark className="h-7 w-7 fill-territory-brand" />
      achegue-se
    </Link>
  );
}
