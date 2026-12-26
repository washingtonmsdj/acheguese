import { Link, useLocation } from "react-router-dom";

import { AUTH_PATHS } from "@/core/auth/constants/authFlow";
import { AccessibilityTrigger } from "@/shared/components/accessibility/AccessibilityTrigger";
import {
  PRIVACY_POLICY_PATH,
  SUPPORT_PATH,
  TERMS_OF_SERVICE_PATH,
} from "@/shared/constants/legal";

export function AuthFooter() {
  const { pathname } = useLocation();

  // No concept, os links legais ficam visíveis no rodapé apenas da tela
  // mobile de entrada. As demais telas têm suas próprias ações contextuais e
  // mantêm só a acessibilidade.
  if (pathname !== AUTH_PATHS.login) {
    return (
      <footer
        className="flex justify-center bg-territory-canvas pt-2 text-[13px] text-territory-muted lg:hidden"
        style={{ paddingBottom: "max(1.25rem, env(safe-area-inset-bottom))" }}
      >
        <AccessibilityTrigger className="min-h-11 rounded-sm px-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/35" />
      </footer>
    );
  }

  return (
    <footer
      className="bg-territory-canvas pt-2 text-territory-muted lg:hidden"
      style={{ paddingBottom: "max(1.25rem, env(safe-area-inset-bottom))" }}
    >
      <nav
        aria-label="Links legais"
        className="mx-auto flex w-full max-w-[430px] items-center justify-center gap-3 px-6 text-[13px]"
      >
        <Link to={TERMS_OF_SERVICE_PATH} className="rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/35">
          Termos
        </Link>
        <span aria-hidden="true">·</span>
        <Link to={PRIVACY_POLICY_PATH} className="rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/35">
          Privacidade
        </Link>
        <span aria-hidden="true">·</span>
        <Link to={SUPPORT_PATH} className="rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/35">
          Ajuda
        </Link>
        <span aria-hidden="true">·</span>
        <AccessibilityTrigger className="rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/35" />
      </nav>
    </footer>
  );
}
