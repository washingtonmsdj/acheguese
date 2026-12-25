import { Link, useNavigate } from "react-router-dom";

import {
  InfoLinks,
  InfoSection,
  PublicInfoPageShell,
} from "@/app/components/public/PublicInfoPageShell";
import { AUTH_PATHS } from "@/core/auth/constants/authFlow";
import { LAUNCH_URLS, TERRITORY_CONFIG } from "@/core/routing/config/territory";
import { SEO } from "@/shared/components/seo/SEO";

const COMMUNITY_NAME = TERRITORY_CONFIG.launch.community.name;

const STEPS = [
  {
    title: "Comece pelo bairro",
    copy: `Abra o ${COMMUNITY_NAME} e veja os bairros que fazem parte.`,
  },
  {
    title: "Ache o que está perto",
    copy: "Procure pelo nome ou pelo que você precisa, na lista ou no mapa. Cada lugar mostra o endereço e o contato que tem.",
  },
  {
    title: "Participe quando quiser",
    copy: "Explore sem cadastro. A conta serve para salvar preferências, mandar mensagem e cuidar da sua empresa.",
  },
] as const;

export default function ComoFuncionaPage() {
  const navigate = useNavigate();

  return (
    <>
      <SEO
        title="Como funciona"
        description={`Entenda como o Achegue-se conecta pessoas, lugares e oportunidades do ${COMMUNITY_NAME}.`}
        url="/como-funciona"
      />

      <PublicInfoPageShell
        subject="favor"
        title="Como funciona"
        description="Primeiro você olha. Se quiser, depois participa."
        onBack={() => navigate(-1)}
      >
        <InfoSection title="Em três passos">
          <ol className="info-steps">
            {STEPS.map((step, index) => (
              <li key={step.title}>
                <span aria-hidden="true">{index + 1}</span>
                <div>
                  <h3>{step.title}</h3>
                  <p>{step.copy}</p>
                </div>
              </li>
            ))}
          </ol>
        </InfoSection>

        <InfoSection title="O que você encontra">
          <InfoLinks
            links={[
              {
                label: "Empresas",
                detail: "Comércio, comida e serviços de quem é daqui",
                to: LAUNCH_URLS.business,
              },
              {
                label: "Mapa",
                detail: "Onde fica cada lugar",
                to: LAUNCH_URLS.map,
              },
              {
                label: "Perto de mim",
                detail: "Do mais perto para o mais longe, usando sua localização",
                to: LAUNCH_URLS.nearby,
              },
              {
                label: "Busca",
                detail: "Procure do jeito que você fala",
                to: LAUNCH_URLS.search,
              },
            ]}
          />
        </InfoSection>

        <InfoSection title="Sem conta">
          <p>
            Você vê empresas, mapa, busca e agenda sem se cadastrar. A sua
            localização só é usada se você permitir.
          </p>
        </InfoSection>

        <InfoSection title="Com sua conta">
          <p>
            Envie mensagens, salve preferências e gerencie seus perfis. Quem tem
            um negócio cria e atualiza a página da empresa.
          </p>
          <Link to={AUTH_PATHS.signup} className="info-button">
            Criar minha conta
          </Link>
        </InfoSection>
      </PublicInfoPageShell>
    </>
  );
}
