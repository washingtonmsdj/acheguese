import { Helmet } from "react-helmet-async";
import { Link } from "react-router-dom";
import { Building2, ChevronRight } from "lucide-react";

import { ResidenceManager } from "@/core/residence/components/ResidenceManager";
import { ACCOUNT_PATHS } from "@/core/routing/config/account";
import { AccountSettingsShell } from "@/modules/profile/components/AccountSettingsShell";

export default function ContaEnderecosPage() {
  return (
    <>
      <Helmet>
        <title>Endereços e território | Achegue-se</title>
      </Helmet>

      <AccountSettingsShell
        title="Endereços e território"
        description="Rua, número e referências ficam só com você. No perfil aparece, no máximo, o bairro."
        backTo={ACCOUNT_PATHS.preferences}
      >
        <section className="acc-section">
          <ResidenceManager />
        </section>

        <section className="acc-section">
          <Link
            to="/central"
            className="flex min-h-14 items-center gap-3"
          >
            <Building2 className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span className="min-w-0 flex-1">
              <span className="block font-medium">Endereço da sua empresa</span>
              <span className="mt-0.5 block text-sm text-territory-muted">
                Fica na página da empresa e não muda sua residência.
              </span>
            </span>
            <ChevronRight
              className="h-5 w-5 shrink-0 text-territory-muted"
              aria-hidden="true"
            />
          </Link>
        </section>
      </AccountSettingsShell>
    </>
  );
}
