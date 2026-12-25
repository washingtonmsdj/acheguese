import { useEffect } from "react";
import { useLocation } from "react-router-dom";

import { SEO } from "@/shared/components/seo/SEO";
import { NoticePage } from "@/shared/components/states/NoticePage";
import { trackNotFound } from "@/shared/utils/errorTracking";

const NotFound = () => {
  const location = useLocation();

  useEffect(() => {
    // Breadcrumb + amostragem, nunca exceção: 404 é navegação, não falha.
    trackNotFound(location.pathname);
  }, [location.pathname]);

  return (
    <>
      {/* Sem `url`: rota inexistente não ganha canonical/og:url (soft-404
          indexável); o SEO substitui description/OG genéricos do index.html. */}
      <SEO
        title="Página não encontrada"
        description="O endereço que você tentou abrir não existe ou foi movido."
        noIndex
      />
      <NoticePage
        title="Página não encontrada"
        primary={{ label: "Voltar para o início", to: "/" }}
      >
        O endereço que você tentou abrir não existe ou foi movido.
      </NoticePage>
    </>
  );
};

export default NotFound;
