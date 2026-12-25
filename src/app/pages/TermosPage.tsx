import { SEO } from "@/shared/components/seo/SEO";
import { useNavigate } from "react-router-dom";

import {
  InfoLinks,
  InfoSection,
  PublicInfoPageShell,
} from "@/app/components/public/PublicInfoPageShell";
import {
  COMMUNITY_GUIDELINE_ENFORCEMENT_STEPS,
  COMMUNITY_GUIDELINES,
  COMMUNITY_GUIDELINES_ANCHOR,
  TERMS_OF_SERVICE_UPDATED_LABEL,
  TERMS_OF_SERVICE_VERSION,
} from "@/core/legal/termsOfService";

const legalForum =
  import.meta.env.VITE_LEGAL_FORUM ??
  "o foro competente definido pela legislação aplicável";

const TERMS_SECTIONS = [
  {
    title: "1. Aceitação dos termos",
    paragraphs: [
      "Ao acessar ou utilizar a plataforma Achegue-se, o usuário declara que leu, compreendeu e aceitou estes Termos de Uso, incluindo as Diretrizes da Comunidade, assim como a Política de Privacidade.",
      "Se o usuário não concordar com qualquer parte destes termos, não deve utilizar a plataforma. O uso continuado após atualizações relevantes representa aceitação das novas condições.",
      "A plataforma é destinada a maiores de 18 anos ou a menores representados e autorizados por seus responsáveis legais, conforme a legislação aplicável.",
    ],
  },
  {
    title: "2. Escopo do serviço",
    paragraphs: [
      "O Achegue-se opera como uma plataforma digital voltada à descoberta territorial, comunicação comunitária e visibilidade de negócios, serviços e classificados locais.",
      "Os recursos podem incluir publicações, recomendações, mapas, páginas territoriais, perfis públicos, módulos de comunidade e fluxos de conta.",
      "A plataforma atua como intermediária tecnológica e não substitui autoridades públicas, relações contratuais privadas ou diligência própria do usuário.",
    ],
  },
  {
    title: "3. Cadastro e segurança da conta",
    paragraphs: [
      "Para acessar recursos autenticados, o usuário deve fornecer dados verdadeiros, atuais e completos, mantendo e-mail, telefone e demais informações essenciais sempre corretos.",
      "Cada conta é pessoal. O usuário deve proteger suas credenciais, evitar compartilhamento indevido e comunicar rapidamente qualquer suspeita de uso não autorizado.",
      "A plataforma pode recusar cadastros, limitar funcionalidades, solicitar verificações adicionais ou encerrar contas quando houver violação destes termos, tentativa de fraude ou uso indevido.",
    ],
  },
  {
    title: "4. Conteúdo e conduta do usuário",
    paragraphs: [
      "O usuário é responsável por todo conteúdo que publicar, comentar, recomendar, anunciar ou compartilhar na plataforma.",
      "Não é permitido divulgar conteúdo ilegal, enganoso, ofensivo, discriminatório, difamatório, abusivo, malicioso, violador de privacidade ou de direitos de terceiros.",
      "Também é proibido usar a plataforma para spam, manipulação de reputação, fraude, assédio, distribuição de malware ou qualquer conduta incompatível com a segurança da comunidade.",
    ],
  },
  {
    title: "5. Moderação e medidas aplicáveis",
    paragraphs: [
      "A plataforma pode revisar conteúdos, sinais de abuso, denúncias e comportamentos de risco por meios humanos e automatizados.",
      "Quando houver descumprimento de regras, a plataforma pode remover conteúdo, limitar alcance, suspender funcionalidades, aplicar bloqueios temporários ou encerrar contas.",
      "Nos casos exigidos por lei ou por preservação de direitos, a plataforma também pode colaborar com autoridades competentes.",
    ],
  },
  {
    title: "6. Responsabilidade, propriedade e foro",
    paragraphs: [
      "A plataforma é fornecida conforme disponibilidade operacional, sem garantia absoluta de continuidade, ausência de falhas ou adequação a qualquer finalidade específica do usuário.",
      "Os elementos proprietários do produto, incluindo marca, identidade visual, software, layout e documentação, permanecem sob titularidade da plataforma ou de seus licenciantes.",
      `Estes termos são regidos pelas leis brasileiras. Fica eleito ${legalForum} para solução de controvérsias, salvo disposição legal específica em sentido diverso.`,
    ],
  },
] as const;

export default function TermosPage() {
  const navigate = useNavigate();

  return (
    <>
      <SEO title="Termos de uso" description="Termos de uso e diretrizes da comunidade do Achegue-se." url="/termos" />

      <PublicInfoPageShell
        subject="civic_report"
        title="Termos de uso"
        description={`Atualizado em ${TERMS_OF_SERVICE_UPDATED_LABEL}. Versão ${TERMS_OF_SERVICE_VERSION}.`}
        onBack={() => navigate(-1)}
      >
        <InfoSection title="Resumo">
          <p>
            Ao criar conta, publicar conteúdo ou interagir com a comunidade, o
            usuário aceita estas condições de uso e se compromete a respeitar as
            regras operacionais, legais e de segurança da plataforma.
          </p>
        </InfoSection>

        {TERMS_SECTIONS.map((section) => (
          <InfoSection key={section.title} title={section.title}>
            {section.paragraphs.map((paragraph) => (
              <p key={paragraph}>{paragraph}</p>
            ))}
          </InfoSection>
        ))}

        <InfoSection
          id={COMMUNITY_GUIDELINES_ANCHOR}
          title="Diretrizes da comunidade"
        >
          <p>
            Estas diretrizes fazem parte dos Termos de Uso e orientam
            publicações, comentários, alertas, recomendações e interações em
            todos os territórios. O aceite da versão vigente é exigido no
            cadastro.
          </p>
          <ul className="info-rules">
            {COMMUNITY_GUIDELINES.map((guideline) => (
              <li key={guideline.id}>
                <h3>{guideline.title}</h3>
                <p>{guideline.description}</p>
              </li>
            ))}
          </ul>
        </InfoSection>

        <InfoSection title="Como a moderação escala">
          <ol className="info-steps">
            {COMMUNITY_GUIDELINE_ENFORCEMENT_STEPS.map((step, index) => (
              <li key={step}>
                <span aria-hidden="true">{index + 1}</span>
                <div>
                  <p>{step}</p>
                </div>
              </li>
            ))}
          </ol>
        </InfoSection>

        <InfoSection title="Leia também">
          <InfoLinks
            links={[
              { label: "Política de privacidade", to: "/privacidade" },
              { label: "Seus dados pessoais", to: "/dpo" },
            ]}
          />
        </InfoSection>
      </PublicInfoPageShell>
    </>
  );
}
