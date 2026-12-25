import { SEO } from "@/shared/components/seo/SEO";
import { useNavigate } from "react-router-dom";

import {
  InfoLinks,
  InfoSection,
  PublicInfoPageShell,
} from "@/app/components/public/PublicInfoPageShell";
import { COMMUNITY_GUIDELINES_PATH } from "@/core/legal/termsOfService";

const POLICY_SECTIONS = [
  {
    title: "1. Introdução e controlador dos dados",
    paragraphs: [
      "Esta Política de Privacidade descreve como o Achegue-se coleta, usa, armazena, compartilha e protege os dados pessoais dos usuários, em conformidade com a LGPD e demais normas aplicáveis.",
      "A plataforma atua como controladora dos dados pessoais coletados e decide sobre as finalidades e meios de tratamento.",
      "Ao criar conta ou usar os serviços, o usuário declara ter lido esta política em conjunto com os Termos de Uso.",
    ],
  },
  {
    title: "2. Dados coletados",
    paragraphs: [
      "Podemos tratar dados de cadastro, como nome, handle, e-mail, senha, estado, cidade e bairro.",
      "Também tratamos dados de uso e navegação, como IP, navegador, sistema operacional, páginas acessadas, horário de acesso e interações.",
      "Conteúdos publicados, comentários, imagens, classificados e informações de localização fornecidas pelo usuário entram no escopo do tratamento quando necessários para a experiência comunitária.",
    ],
  },
  {
    title: "3. Finalidades do tratamento",
    paragraphs: [
      "Os dados são usados para criar e gerenciar a conta, autenticar o usuário, operar os serviços contratados e enviar comunicações necessárias ao funcionamento da plataforma.",
      "Também tratamos dados para personalização, segurança da comunidade, prevenção a fraude, moderação de conteúdo e melhoria contínua do produto.",
      "Quando exigido, o tratamento pode ocorrer por cumprimento de obrigação legal, exercício regular de direitos ou consentimento do titular.",
    ],
  },
  {
    title: "4. Compartilhamento de dados",
    paragraphs: [
      "Não vendemos dados pessoais para terceiros com finalidade de marketing.",
      "Podemos compartilhar dados com fornecedores que operam autenticação, hospedagem, analytics, suporte e outras funções essenciais, sempre sob contrato e necessidade operacional.",
      "Também pode haver compartilhamento por obrigação legal, proteção de direitos, resposta a ordens de autoridade competente ou operações societárias.",
    ],
  },
  {
    title: "5. Segurança dos dados",
    paragraphs: [
      "Adotamos medidas técnicas e organizacionais para proteger os dados contra acesso indevido, destruição, perda, alteração ou divulgação não autorizada.",
      "Isso inclui criptografia em trânsito, armazenamento seguro de credenciais, verificação de senhas comprometidas e controles internos de acesso.",
      "Em caso de incidente relevante, seguimos o fluxo de resposta adequado e notificamos titulares e autoridades quando a legislação exigir.",
    ],
  },
  {
    title: "6. Direitos do titular",
    paragraphs: [
      "Nos termos da LGPD, o titular pode solicitar confirmação de tratamento, acesso, correção, anonimização, bloqueio, exclusão, portabilidade e informações sobre compartilhamento.",
      "Também pode revogar consentimentos e exercer oposição quando a base legal permitir.",
      "Solicitações relacionadas à privacidade devem ser encaminhadas pelos canais oficiais da plataforma ou pela página de contato com o DPO.",
    ],
  },
  {
    title: "7. Cookies e tecnologias similares",
    paragraphs: [
      "Utilizamos cookies e tecnologias equivalentes para autenticação, continuidade de sessão, preferências de exibição e mediação de desempenho.",
      "Cookies essenciais sustentam o funcionamento básico da plataforma. Outros recursos podem ser gerenciados pelo usuário conforme as configurações do navegador e do produto.",
    ],
  },
  {
    title: "8. Transferência internacional de dados",
    paragraphs: [
      "Alguns dados podem ser processados fora do Brasil, inclusive em provedores internacionais de infraestrutura e serviços de nuvem.",
      "Quando isso ocorrer, adotamos salvaguardas contratuais e técnicas compatíveis com o nível de proteção exigido pela LGPD.",
    ],
  },
  {
    title: "9. Retenção de dados",
    paragraphs: [
      "Os dados são mantidos pelo tempo necessário para cumprir as finalidades desta política, respeitando obrigações legais, prazos de segurança e necessidades legítimas da operação.",
      "Dados de conta, logs e conteúdos publicados podem seguir prazos distintos conforme a natureza do tratamento e a legislação aplicável.",
    ],
  },
  {
    title: "10. Contato e encarregado de dados",
    paragraphs: [
      "Em caso de dúvidas, exercício de direitos ou reporte de incidente envolvendo dados pessoais, use os canais oficiais de suporte ou a página do encarregado de dados.",
      "Esta política pode ser atualizada periodicamente. Alterações relevantes serão comunicadas pelos canais da plataforma.",
    ],
  },
] as const;

export default function PrivacidadePage() {
  const navigate = useNavigate();

  return (
    <>
      <SEO title="Política de privacidade" description="Como o Achegue-se trata dados pessoais, conforme a LGPD." url="/privacidade" />

      <PublicInfoPageShell
        subject="evento"
        title="Política de privacidade"
        description="Atualizada em março de 2026."
        onBack={() => navigate(-1)}
      >
        <InfoSection title="Resumo">
          <p>
            Esta política se alinha à Lei Geral de Proteção de Dados Pessoais e
            ao Marco Civil da Internet. O tratamento de dados deve seguir
            necessidade, finalidade, segurança e transparência.
          </p>
        </InfoSection>

        {POLICY_SECTIONS.map((section) => (
          <InfoSection key={section.title} title={section.title}>
            {section.paragraphs.map((paragraph) => (
              <p key={paragraph}>{paragraph}</p>
            ))}
          </InfoSection>
        ))}

        <InfoSection title="Leia também">
          <InfoLinks
            links={[
              {
                label: "Seus dados pessoais",
                detail: "Pedir acesso, correção ou exclusão",
                to: "/dpo",
              },
              { label: "Termos de uso", to: "/termos" },
              {
                label: "Diretrizes da comunidade",
                to: COMMUNITY_GUIDELINES_PATH,
              },
            ]}
          />
        </InfoSection>
      </PublicInfoPageShell>
    </>
  );
}
