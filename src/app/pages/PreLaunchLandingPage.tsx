import { CalendarDays, Map, Store, UtensilsCrossed } from "lucide-react";
import { Helmet } from "react-helmet-async";

import { SALVADOR_COMMUNITY_LAUNCH_CLUSTER } from "@/core/community/config/communityLaunch";
import { TERRITORY_CONFIG } from "@/core/routing/config/territory";
import { AchegueMark } from "@/shared/components/branding/AchegueMark";
import { NeighborhoodHill } from "@/shared/components/branding/NeighborhoodHill";
import PreLaunchWaitlist from "./PreLaunchWaitlist";
import "./PreLaunchLandingPage.css";

const COMMUNITY_NAME = TERRITORY_CONFIG.launch.community.name;
const CITY_NAME = TERRITORY_CONFIG.launch.name;
const NEIGHBORHOODS = new Intl.ListFormat("pt-BR").format(
  SALVADOR_COMMUNITY_LAUNCH_CLUSTER.map(({ name }) => name),
);

const FIRST_PARTS = [
  {
    subject: "pergunta",
    icon: Store,
    title: "Comércio e serviços",
    copy: "Quem vende, conserta e atende no bairro, com endereço e contato.",
  },
  {
    subject: "alerta",
    icon: UtensilsCrossed,
    title: "Comida",
    copy: "Do almoço à pizza de sexta, perto de casa.",
  },
  {
    subject: "recomendacao",
    icon: Map,
    title: "Mapa",
    copy: "Cada lugar no ponto certo, para chegar sem se perder.",
  },
  {
    subject: "evento",
    icon: CalendarDays,
    title: "Agenda",
    copy: "O que vai acontecer por aqui, com data e lugar.",
  },
] as const;

const QUESTIONS = [
  {
    question: "O Achegue-se já está funcionando?",
    answer: `Ainda não. Estamos preparando a abertura pelo ${COMMUNITY_NAME}, em ${CITY_NAME}. Quem está na lista fica sabendo primeiro.`,
  },
  {
    question: "Quem pode participar?",
    answer:
      "Quem mora, trabalha, vende ou circula pela região. No cadastro, diga qual é o seu caso.",
  },
  {
    question: "Tenho um negócio. O que faço?",
    answer:
      "Entre na lista e escolha “Tenho negócio”. Vamos avisar quando você puder criar a página da sua empresa.",
  },
  {
    question: "Vai chegar a outras cidades?",
    answer:
      "Essa é a ideia, um bairro de cada vez. Ainda não há datas de lançamento para outras regiões.",
  },
] as const;

/** Página de espera: um pedido só, entrar na lista. */
export default function PreLaunchLandingPage() {
  return (
    <div className="prelaunch">
      <Helmet>
        <title>Achegue-se | O seu bairro inteiro, em um só lugar.</title>
        <meta
          name="description"
          content={`O Achegue-se vai abrir pelo ${COMMUNITY_NAME}, em ${CITY_NAME}. Entre na lista de espera e saiba primeiro.`}
        />
        <meta name="robots" content="noindex, nofollow" />
      </Helmet>
      <a className="prelaunch-skip" href="#main-content">
        Ir para o conteúdo
      </a>

      <header className="prelaunch-wrap prelaunch-header">
        <AchegueMark />
        achegue-se
      </header>

      <main id="main-content" tabIndex={-1}>
        <section className="prelaunch-hero">
          <div className="prelaunch-wrap prelaunch-hero-grid">
            <div>
              <h1>O seu bairro inteiro, em um só lugar.</h1>
              <p className="prelaunch-lead">
                Comércio, comida, serviços e agenda do {COMMUNITY_NAME}. Estamos
                quase abrindo.
              </p>
              <a className="prelaunch-cta" href="#participar">
                Quero fazer parte
              </a>
            </div>
            <NeighborhoodHill className="prelaunch-hill" />
          </div>
        </section>

        <section
          id="participar"
          className="prelaunch-wrap prelaunch-section prelaunch-join"
          aria-labelledby="join-title"
        >
          <div>
            <h2 id="join-title">Entre na lista de espera</h2>
            <p>
              A gente avisa você quando abrir. O contato serve só para isso e
              não aparece para ninguém.
            </p>
          </div>
          <PreLaunchWaitlist />
        </section>

        <section className="prelaunch-wrap prelaunch-section" aria-labelledby="parts-title">
          <h2 id="parts-title">O que abre primeiro</h2>
          <ul className="prelaunch-parts">
            {FIRST_PARTS.map(({ subject, icon: Icon, title, copy }) => (
              <li key={title} className="community-type" data-subject={subject}>
                <span aria-hidden="true">
                  <Icon />
                </span>
                <div>
                  <h3>{title}</h3>
                  <p>{copy}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section className="prelaunch-wrap prelaunch-section" aria-labelledby="where-title">
          <h2 id="where-title">Onde começa</h2>
          <p>
            Pelos quatro bairros do {COMMUNITY_NAME}: {NEIGHBORHOODS}. Outros
            entram aos poucos.
          </p>
        </section>

        <section className="prelaunch-wrap prelaunch-section" aria-labelledby="faq-title">
          <h2 id="faq-title">Dúvidas</h2>
          <div className="prelaunch-faq">
            {QUESTIONS.map(({ question, answer }) => (
              <details key={question}>
                <summary>{question}</summary>
                <p>{answer}</p>
              </details>
            ))}
          </div>
        </section>
      </main>

      <footer className="prelaunch-wrap prelaunch-footer">
        © {new Date().getFullYear()} Achegue-se, {CITY_NAME}
      </footer>
    </div>
  );
}
