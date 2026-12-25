import { SidebarTrigger } from "@/shared/components/ui/sidebar";
import { Link } from "react-router-dom";
import { Home, LogOut } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { SafeLink } from "@/shared/components/security";
import { AuthService } from "@/core/auth/services/AuthService";
import { buildPublicAbsoluteUrl } from "@/shared/config/publicAppOrigin";
import { useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { MultiProfileSwitcher } from "@/core/profiles/components/MultiProfileSwitcher";

/**
 * CentralHeader
 *
 * Header principal da Central.
 */
interface CentralHeaderProps {
  readonly billingEnabled: boolean;
  readonly brand?: ReactNode;
  readonly showNavigation?: boolean;
}

export function CentralHeader({
  billingEnabled,
  brand,
  showNavigation = true,
}: CentralHeaderProps) {
  const publicHomeUrl = buildPublicAbsoluteUrl("/");

  const [signingOut, setSigningOut] = useState(false);
  const signingOutRef = useRef(false);

  const handleLogout = async () => {
    if (signingOutRef.current) return;
    signingOutRef.current = true;
    setSigningOut(true);
    try {
      await AuthService.signOut();
      window.location.replace("/login");
    } catch {
      // Fail-closed: a sessão local não foi encerrada com segurança, então
      // permanecer na tela e avisar — nunca fingir logout nem engolir o erro.
      signingOutRef.current = false;
      setSigningOut(false);
      toast.error("Não foi possível sair da conta agora. Tente novamente.");
    }
  };

  return (
    <header className="sticky top-0 z-40 flex h-14 w-full items-center gap-3 border-b border-territory-border bg-territory-surface px-4 text-territory-ink">
      {showNavigation ? (
        <SidebarTrigger className="text-territory-muted hover:text-territory-ink md:mr-2" />
      ) : null}
      <div className="min-w-0 shrink-0">{brand}</div>

      <div className="ml-auto flex min-w-0 items-center gap-1 sm:gap-3">
        <MultiProfileSwitcher compact />
        <SafeLink
          href={publicHomeUrl}
          className="hidden min-h-11 items-center gap-1.5 text-territory-muted-strong transition-colors hover:text-territory-ink sm:inline-flex"
          aria-label="Voltar ao site"
        >
          <Home className="h-4 w-4" />
          <span className="hidden sm:inline">Ver site</span>
        </SafeLink>
        {billingEnabled ? (
          <Link
            to="/planos"
            className="hidden min-h-11 items-center text-territory-muted-strong transition-colors hover:text-territory-ink sm:inline-flex"
          >
            Planos
          </Link>
        ) : null}
        <Link
          to="/sobre"
          className="hidden min-h-11 items-center text-territory-muted-strong transition-colors hover:text-territory-ink sm:inline-flex"
        >
          Sobre
        </Link>
        <Link
          to="/conta"
          className="hidden min-h-11 items-center font-medium text-territory-ink transition-colors hover:text-territory-brand sm:inline-flex"
          aria-label="Minha conta"
        >
          Conta
        </Link>
        <Button
          variant="ghost"
          size="icon"
          className="h-11 w-11 shrink-0 rounded-full text-territory-muted hover:bg-territory-raised hover:text-territory-ink"
          aria-label="Sair da conta"
          onClick={handleLogout}
          disabled={signingOut}
        >
          <LogOut className="h-5 w-5" />
        </Button>
      </div>
    </header>
  );
}
