import type { ReactNode } from "react";
import { ArrowLeft, ChevronRight } from "lucide-react";
import { Link } from "react-router-dom";

import { PublicBrandHeader } from "@/app/components/navigation/PublicBrandHeader";
import { LAUNCH_URLS } from "@/core/routing/config/territory";
import {
  DATA_PROTECTION_CONTACT_PATH,
  PRIVACY_POLICY_PATH,
  SUPPORT_PATH,
  TERMS_OF_SERVICE_PATH,
} from "@/shared/constants/legal";
import "@/core/community-feed/styles/communityIdentity.css";
import "./PublicInfoPageShell.css";

type InfoSubject =
  | "pergunta"
  | "recomendacao"
  | "favor"
  | "evento"
  | "desapego"
  | "civic_report";

interface PublicInfoPageShellProps {
  readonly title: string;
  readonly description: string;
  /** Cor da página, a mesma das casas do morro. */
  readonly subject: InfoSubject;
  readonly onBack: () => void;
  readonly children: ReactNode;
}

const HEADER_URLS = {
  nearby: LAUNCH_URLS.nearby,
  business: LAUNCH_URLS.business,
  map: LAUNCH_URLS.map,
  search: LAUNCH_URLS.search,
};

const FOOTER_LINKS = [
  { label: "Sobre", to: "/sobre" },
  { label: "Como funciona", to: "/como-funciona" },
  { label: "Contato", to: SUPPORT_PATH },
  { label: "Termos", to: TERMS_OF_SERVICE_PATH },
  { label: "Privacidade", to: PRIVACY_POLICY_PATH },
  { label: "Seus dados", to: DATA_PROTECTION_CONTACT_PATH },
] as const;

/** Páginas de leitura: sobre, como funciona, contato, termos, privacidade e dados. */
export function PublicInfoPageShell({
  title,
  description,
  subject,
  onBack,
  children,
}: PublicInfoPageShellProps) {
  return (
    <div className="info-page community-subject" data-subject={subject}>
      <PublicBrandHeader urls={HEADER_URLS} />
      <main id="main-content" tabIndex={-1}>
        <header className="info-cover community-cover">
          <div className="info-wrap">
            <button type="button" className="info-back" onClick={onBack}>
              <ArrowLeft aria-hidden="true" />
              Voltar
            </button>
            <h1>{title}</h1>
            <p>{description}</p>
          </div>
        </header>
        <div className="info-wrap info-body">{children}</div>
      </main>
      <footer className="info-footer">
        <nav className="info-wrap" aria-label="Páginas do Achegue-se">
          {FOOTER_LINKS.map((link) => (
            <Link key={link.to} to={link.to}>
              {link.label}
            </Link>
          ))}
        </nav>
      </footer>
    </div>
  );
}

export function InfoSection({
  title,
  id,
  children,
}: {
  title: string;
  id?: string;
  children: ReactNode;
}) {
  return (
    <section id={id} className="info-section">
      <h2>{title}</h2>
      {children}
    </section>
  );
}

export interface InfoLink {
  label: string;
  detail?: string;
  to: string;
}

export function InfoLinks({ links }: { links: readonly InfoLink[] }) {
  return (
    <ul className="info-links">
      {links.map((link) => (
        <li key={link.to}>
          <Link to={link.to}>
            <span>
              <strong>{link.label}</strong>
              {link.detail ? <small>{link.detail}</small> : null}
            </span>
            <ChevronRight aria-hidden="true" />
          </Link>
        </li>
      ))}
    </ul>
  );
}
