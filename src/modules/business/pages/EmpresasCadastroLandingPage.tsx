import type { ReactNode } from "react";
import type { VerticalKey } from "@/core/verticals/config";
import CriarEmpresaPage from "./CriarEmpresaPage";

interface EmpresasCadastroLandingPageProps {
  header?: ReactNode;
  enabledVerticalKeys?: readonly VerticalKey[];
}

export default function EmpresasCadastroLandingPage({
  header,
  enabledVerticalKeys = [],
}: EmpresasCadastroLandingPageProps) {
  return (
    <>
      {header}
      {/* Alvo do skip link do shell (SkipToContent) (#main-content); na rota da
          Central quem fornece esse marco é o CentralLayout, por isso o id
          mora neste wrapper e não no CriarEmpresaPage (evita id duplicado). */}
      <main id="main-content" tabIndex={-1}>
        <CriarEmpresaPage enabledVerticalKeys={enabledVerticalKeys} />
      </main>
    </>
  );
}
