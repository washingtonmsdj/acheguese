import { Helmet } from "react-helmet-async";

/**
 * Superficies operacionais/logadas/transacionais de qualquer modulo
 * (retorno de checkout, gestao da propria assinatura, dashboards de
 * gestao, formularios de solicitacao) nunca sao indexaveis — nem com o
 * modulo ativo. Diferente das landings publicas (gate de ciclo de vida
 * do modulo), aqui o robots e FIXO: a pagina expoe dados do
 * proprio usuario ou so faz sentido dentro de um fluxo/sessao.
 * Generaliza o MobilityOperationalSeo (onda 20) para os demais modulos.
 */
export function OperationalSeo({ title }: { title?: string }) {
  return (
    <Helmet>
      {title ? <title>{`${title} | Achegue-se`}</title> : null}
      <meta name="robots" content="noindex, nofollow" />
    </Helmet>
  );
}
