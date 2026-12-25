import { useEffect } from "react";
import { Helmet } from "react-helmet-async";
import { useLocation } from "react-router-dom";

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
      <Helmet>
        <title>Página não encontrada | Achegue-se</title>
        <meta name="robots" content="noindex, nofollow" />
      </Helmet>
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
