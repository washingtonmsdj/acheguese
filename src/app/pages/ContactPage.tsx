import { useNavigate, useSearchParams } from "react-router-dom";

import {
  InfoLinks,
  InfoSection,
  PublicInfoPageShell,
} from "@/app/components/public/PublicInfoPageShell";
import { SafeLink } from "@/shared/components/security";
import { SEO } from "@/shared/components/seo/SEO";
import { buildMailtoUrl } from "@/shared/utils/contactLinks";

const contactEmail = import.meta.env.VITE_CONTACT_EMAIL ?? "";

export default function ContactPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const requestedCity = searchParams.get("cidade")?.trim();
  const contactEmailUrl = buildMailtoUrl(contactEmail);

  return (
    <>
      <SEO
        title="Entre em contato"
        description="Fale com o Achegue-se: ajuda para usar o site, parcerias e novos bairros."
        url="/contato"
      />

      <PublicInfoPageShell
        subject="recomendacao"
        title="Entre em contato"
        description="Ajuda para usar o site, parcerias e novos bairros."
        onBack={() => navigate(-1)}
      >
        <InfoSection title="Escreva para a gente">
          {requestedCity ? (
            <p>
              Quer o Achegue-se em {requestedCity}? Conte de que bairro você é e
              o que não pode faltar.
            </p>
          ) : (
            <p>
              Conte o que aconteceu e, se for sobre uma página, mande o endereço
              dela. Isso ajuda a resolver na primeira resposta.
            </p>
          )}
          {contactEmailUrl ? (
            <p>
              <SafeLink href={contactEmailUrl} className="break-all">
                {contactEmail}
              </SafeLink>
            </p>
          ) : (
            <p>Nosso e-mail de atendimento ainda não está no ar.</p>
          )}
        </InfoSection>

        <InfoSection title="Pode ser mais rápido">
          <InfoLinks
            links={[
              {
                label: "Seus dados pessoais",
                detail: "Pedir acesso, correção ou exclusão",
                to: "/dpo",
              },
              {
                label: "Como funciona",
                detail: "Procurar, ver no mapa e criar conta",
                to: "/como-funciona",
              },
              {
                label: "Sobre o Achegue-se",
                detail: "O que é e onde já funciona",
                to: "/sobre",
              },
              {
                label: "Política de privacidade",
                detail: "O que guardamos e por quê",
                to: "/privacidade",
              },
            ]}
          />
        </InfoSection>
      </PublicInfoPageShell>
    </>
  );
}
