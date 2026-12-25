import { useEffect } from "react";
import { Helmet } from "react-helmet-async";
import { Link, useLocation } from "react-router-dom";

import { AchegueMark } from "@/shared/components/branding/AchegueMark";
import { trackNotFound } from "@/shared/utils/errorTracking";
import "@/core/community-feed/styles/communityIdentity.css";

const NotFound = () => {
  const location = useLocation();

  useEffect(() => {
    // Breadcrumb + amostragem, nunca exceção: 404 é navegação, não falha.
    trackNotFound(location.pathname);
  }, [location.pathname]);

  return (
    <div className="community-scope flex min-h-[100dvh] items-center bg-territory-surface">
      <Helmet>
        <title>Página não encontrada | Achegue-se</title>
        <meta name="robots" content="noindex, nofollow" />
      </Helmet>
      <main className="mx-auto w-[min(100%_-_2rem,30rem)] py-10">
        <AchegueMark className="h-12 w-12 fill-territory-brand" />
        <h1 className="mt-6 text-balance text-territory-ink text-[2rem] font-semibold leading-tight tracking-[-0.02em]">
          Página não encontrada
        </h1>
        <p className="mt-3 text-territory-muted-strong">
          O endereço que você tentou abrir não existe ou foi movido.
        </p>
        <Link
          to="/"
          className="mt-7 inline-flex min-h-12 items-center justify-center rounded-full bg-territory-brand px-6 font-semibold !text-[hsl(var(--on-brand))] hover:bg-territory-brand-strong"
        >
          Voltar para o início
        </Link>
      </main>
    </div>
  );
};

export default NotFound;
