import { Link, useLocation, useNavigate } from "react-router-dom";

import { AuthConceptIcon } from "@/app/components/auth/AuthConceptIcon";
import { NeighborhoodHill } from "@/shared/components/branding/NeighborhoodHill";
import { AUTH_PATHS } from "@/core/auth/constants/authFlow";
import { AchegueMark } from "@/shared/components/branding/AchegueMark";
import { AccessibilityTrigger } from "@/shared/components/accessibility/AccessibilityTrigger";
import { SUPPORT_PATH } from "@/shared/constants/legal";

import "@/core/community-feed/styles/communityIdentity.css";
import "./auth-concept-layout.css";

interface AuthBrandHeaderProps {
  secondaryHref?: string;
  secondaryLabel?: string;
  showBack?: boolean;
}

export function AuthBrandHeader({
  secondaryHref,
  secondaryLabel,
  showBack = true,
}: AuthBrandHeaderProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const showRecoveryBackLabel = location.pathname === AUTH_PATHS.passwordReset;
  const hasSecondaryAction = Boolean(secondaryHref && secondaryLabel);

  const handleBack = () => {
    // Em uma entrada direta não existe histórico interno confiável para voltar.
    // Nesse caso usamos a ação secundária da própria tela (quando houver) ou a
    // página inicial, evitando mandar a pessoa para fora do Achegue-se.
    if (location.key === "default") {
      navigate(secondaryHref ?? "/");
      return;
    }

    navigate(-1);
  };

  return (
    <header
      className="border-territory-border bg-territory-canvas text-territory-ink lg:border-b"
      style={{ paddingTop: "env(safe-area-inset-top)" }}
    >
      <div className="relative mx-auto flex h-[68px] w-full max-w-[430px] items-center justify-center px-5 lg:h-[72px] lg:max-w-none lg:justify-start lg:px-10 xl:px-12">
        {showBack ? (
          <button
            type="button"
            onClick={handleBack}
            className={`absolute left-4 flex h-10 items-center justify-center rounded-full bg-territory-surface text-territory-ink transition-colors hover:bg-territory-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/35 lg:hidden ${showRecoveryBackLabel ? "gap-1.5 px-1.5" : "w-10"}`}
            aria-label="Voltar"
          >
            <AuthConceptIcon name="back" />
            {showRecoveryBackLabel ? (
              <span className="pr-1 text-[14px] font-medium leading-none">Voltar</span>
            ) : null}
          </button>
        ) : null}

        <Link
          to="/"
          aria-label="Achegue-se — início"
          className="inline-flex items-center gap-2 rounded-md px-2 py-1 font-heading text-[1.25rem] font-medium tracking-[-0.02em] text-territory-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/35 lg:px-0 lg:text-[1.375rem]"
        >
          <AchegueMark className="h-7 w-7 fill-current text-territory-brand" />
          achegue-se
        </Link>

        <nav aria-label="Ações públicas" className="ml-auto hidden items-center gap-7 text-[15px] font-medium text-territory-ink lg:flex">
          <Link to="/" className="rounded px-1 py-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/35">
            Explorar sem conta
          </Link>
          <Link to={SUPPORT_PATH} className="rounded px-1 py-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/35">
            Ajuda
          </Link>
          <AccessibilityTrigger className="rounded px-1 py-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/35" />
          {hasSecondaryAction ? (
            <Link
              to={secondaryHref!}
              className="flex min-h-11 items-center rounded-full bg-territory-brand px-5 font-semibold text-territory-on-brand transition-colors hover:bg-territory-brand-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/35"
            >
              {secondaryLabel}
            </Link>
          ) : null}
        </nav>
      </div>
      <NeighborhoodHill street className="block w-full lg:hidden" />
    </header>
  );
}
