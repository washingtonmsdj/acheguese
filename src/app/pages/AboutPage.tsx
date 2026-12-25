import { useNavigate } from "react-router-dom";

import {
  InfoLinks,
  InfoSection,
  PublicInfoPageShell,
} from "@/app/components/public/PublicInfoPageShell";
import { LAUNCH_URLS, TERRITORY_CONFIG } from "@/core/routing/config/territory";
import {
  LAUNCH_COMMUNITY_MEMBER_LABELS,
  LAUNCH_COMMUNITY_NAME,
} from "@/core/routing/utils/publicTerritoryFallbacks";
import { SEO } from "@/shared/components/seo/SEO";

const LAUNCH_CITY = TERRITORY_CONFIG.launch.name;
const LAUNCH_MEMBERS = new Intl.ListFormat("pt-BR").format([
  ...LAUNCH_COMMUNITY_MEMBER_LABELS,
]);

export default function AboutPage() {
  const navigate = useNavigate();

  return (
    <>
      <SEO
        title="Sobre"
        description="O Achegue-se junta o comércio, os serviços e os lugares do bairro em um site só."
        url="/sobre"
      />

      <PublicInfoPageShell
        subject="pergunta"
        title="Sobre o Achegue-se"
        description="O bairro inteiro em um lugar só."
        onBack={() => navigate(-1)}
      >
        <InfoSection title="O que é">
          <p>
            Muita coisa boa do bairro só se descobre perguntando. O Achegue-se
            junta comércio, serviços e lugares em um site só: você procura do
            seu jeito, vê no mapa e chega com o endereço certo.
          </p>
        </InfoSection>

        <InfoSection title="Onde funciona">
          <p>
            Começamos pelo {LAUNCH_COMMUNITY_NAME}, em {LAUNCH_CITY}:{" "}
            {LAUNCH_MEMBERS}. Outros bairros e cidades entram aos poucos, um de
            cada vez.
          </p>
        </InfoSection>

        <InfoSection title="Como cuidamos da informação">
          <p>
            Cada lugar aparece uma vez só, no bairro a que pertence. Quando
            falta um horário ou um telefone, a página diz que falta, em vez de
            chutar.
          </p>
        </InfoSection>

        <InfoSection title="O que vem depois">
          <p>
            Hoje dá para usar empresas, mapa, busca, serviços e agenda. As outras
            partes estão em preparo, e cada uma só abre quando estiver pronta.
          </p>
        </InfoSection>

        <InfoSection title="Por onde começar">
          <InfoLinks
            links={[
              {
                label: "Conhecer o bairro",
                detail: LAUNCH_COMMUNITY_NAME,
                to: LAUNCH_URLS.portal,
              },
              {
                label: "Cadastrar minha empresa",
                detail: "Página com fotos, horário e contato",
                to: "/empresas/cadastrar",
              },
              {
                label: "Falar com a gente",
                detail: "Dúvidas, parcerias e novos bairros",
                to: "/contato",
              },
            ]}
          />
        </InfoSection>
      </PublicInfoPageShell>
    </>
  );
}
