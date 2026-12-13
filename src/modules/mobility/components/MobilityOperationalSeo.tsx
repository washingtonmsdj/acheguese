import { Helmet } from "react-helmet-async";

/**
 * Superficies operacionais/logadas da mobilidade (painel do passageiro,
 * motorista e motoboy, perfil proprio do motorista, busca em andamento,
 * tracking por token, historico, contatos de emergencia e cadastro de
 * motorista) nunca sao indexaveis — nem com o modulo de mobilidade ativo.
 * Diferente da landing publica (gate de ciclo de vida do modulo),
 * aqui o robots e fixo: a pagina expoe dados pessoais/operacionais do
 * proprio usuario e so faz sentido dentro da sessao.
 */
export function MobilityOperationalSeo() {
  return (
    <Helmet>
      <meta name="robots" content="noindex, nofollow" />
    </Helmet>
  );
}
