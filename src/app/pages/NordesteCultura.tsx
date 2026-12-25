import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { AREA_SUBJECT, areaPath } from "./nordeste/areas";
import { SeeAll } from "./NordesteUi";

/**
 * Cultura e história do território.
 * Só entram fatos com fonte consultada em 10/12/2026. Cada marco traz o link da fonte.
 * Animações: números do Carnaval contam ao aparecer; a linha do tempo se preenche com a
 * rolagem e os marcos surgem um a um. Tudo é desligado com prefers-reduced-motion.
 */
type MilestoneTag = "territorio" | "seguranca" | "saude" | "carnaval" | "moradia" | "lazer";

const TAG_LABELS: Record<MilestoneTag, string> = {
  territorio: "Território",
  seguranca: "Segurança",
  saude: "Saúde",
  carnaval: "Carnaval",
  moradia: "Moradia",
  lazer: "Lazer",
};

type Milestone = {
  id: string;
  when: string;
  tag: MilestoneTag;
  title: string;
  text: string;
  sourceLabel: string;
  sourceUrl: string;
};

const TIMELINE: Milestone[] = [
  {
    id: "ocupacao-1950",
    when: "1950",
    tag: "territorio",
    title: "O território se enche de moradores",
    text: "Com a extinção das fazendas de Pituba e Amaralina, famílias passam a ocupar o Nordeste de Amaralina e formam o território que hoje conhecemos.",
    sourceLabel: "Dissertação UFC (2025)",
    sourceUrl: "https://repositorio.ufc.br/ri/bitstream/riufc/83903/3/2025_dis_acsantos.pdf",
  },
  {
    id: "bcs-2011",
    when: "2011",
    tag: "seguranca",
    title: "Três Bases Comunitárias de Segurança",
    text: "Em 27 de setembro, o Governo da Bahia inaugura as três bases do Complexo: Nordeste, Santa Cruz e Vale das Pedrinhas.",
    sourceLabel: "Jornal Grande Bahia",
    sourceUrl: "https://jornalgrandebahia.com.br/?p=43803",
  },
  {
    id: "multicentro-2014",
    when: "2014",
    tag: "saude",
    title: "Multicentro de Saúde no Vale das Pedrinhas",
    text: "Inaugurado em 26 de março pela Prefeitura, com capacidade para até 500 atendimentos por dia.",
    sourceLabel: "BNews",
    sourceUrl:
      "https://www.bnews.com.br/noticias/politica/83338-multicentro-de-saude-vai-atender-500-pessoas-por-dia-no-vale-das-pedrinhas.html",
  },
  {
    id: "circuito-2015",
    when: "2015–16",
    tag: "carnaval",
    title: "Circuito Mestre Bimba no Carnaval oficial",
    text: "O circuito passa a integrar a programação oficial do Carnaval de Salvador. A imprensa registra 2015 e 2016 como o marco.",
    sourceLabel: "A Tarde",
    sourceUrl:
      "https://atarde.com.br/politica/bahia/descentralizacao-estrategica-diz-silvio-sobre-circuito-mestre-bimba-1218338",
  },
  {
    id: "canal-2019",
    when: "2019",
    tag: "lazer",
    title: "Canal do Vale das Pedrinhas urbanizado",
    text: "A Prefeitura entrega a obra que criou um espaço de convivência e lazer no lugar do canal.",
    sourceLabel: "BNews",
    sourceUrl:
      "https://www.bnews.com.br/noticias/politica/249385-urbanizacao-de-canal-marca-transformacao-do-vale-das-pedrinhas.html",
  },
  {
    id: "casa-legal-2025",
    when: "2025",
    tag: "moradia",
    title: "716 títulos de propriedade",
    text: "Em 9 de junho, o programa Casa Legal entrega 716 títulos a moradores do Complexo do Nordeste de Amaralina.",
    sourceLabel: "Correio",
    sourceUrl:
      "https://www.correio24horas.com.br/salvador/prefeitura-entrega-mais-de-22-mil-titulos-de-propriedade-em-salvador-0625",
  },
  {
    id: "olodum-2026",
    when: "2026",
    tag: "carnaval",
    title: "Olodum e Ilê Aiyê no Circuito",
    text: "Pela primeira vez, as duas bandas se apresentam no Circuito Mestre Bimba. O Olodum abre a folia, ao lado do Bloco da Capoeira.",
    sourceLabel: "Correio",
    sourceUrl:
      "https://www.correio24horas.com.br/carnaval/carnaval-do-nordeste-de-amaralina-tera-shows-de-graca-de-o-kannalha-olodum-e-ile-aiye-0226",
  },
];

type CircuitStat = { id: string; value: number; prefix?: string; suffix?: string; label: string };

const CIRCUIT_STATS: CircuitStat[] = [
  { id: "publico", value: 170, prefix: "+", suffix: " mil", label: "pessoas da comunidade na festa" },
  { id: "economia", value: 7, prefix: "R$ ", suffix: " mi", label: "movimentados na economia local" },
  { id: "dias", value: 7, suffix: " dias", label: "de folia no bairro" },
  { id: "percurso", value: 2, prefix: "~", suffix: " km", label: "de percurso na rua principal" },
];

const STATS_SOURCE_URL =
  "https://atarde.com.br/politica/bahia/descentralizacao-estrategica-diz-silvio-sobre-circuito-mestre-bimba-1218338";

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
}

function CountUp({ stat, active }: { stat: CircuitStat; active: boolean }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!active) return;
    if (prefersReducedMotion()) {
      setN(stat.value);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const duration = 1500;
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setN(Math.round(stat.value * eased));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [active, stat.value]);
  const final = `${stat.prefix ?? ""}${stat.value}${stat.suffix ?? ""}`;
  return (
    <>
      <span className="nh-sr-only">{final}</span>
      <span aria-hidden="true">{`${stat.prefix ?? ""}${n}${stat.suffix ?? ""}`}</span>
    </>
  );
}

export function CulturaSection({ preview = false }: { preview?: boolean }) {
  const statsRef = useRef<HTMLUListElement>(null);
  const timelineRef = useRef<HTMLOListElement>(null);
  const [statsActive, setStatsActive] = useState(false);

  /* números contam quando o bloco aparece */
  useEffect(() => {
    const el = statsRef.current;
    if (!el) return;
    if (!("IntersectionObserver" in window)) {
      setStatsActive(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setStatsActive(true);
          io.disconnect();
        }
      },
      { threshold: 0.4 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  /* linha do tempo: marcos surgem e a linha se preenche com a rolagem */
  useEffect(() => {
    const list = timelineRef.current;
    if (!list) return;
    const items = Array.from(list.querySelectorAll<HTMLElement>("[data-reveal]"));
    list.classList.add("nh-tl--js");

    let io: IntersectionObserver | undefined;
    if ("IntersectionObserver" in window && !prefersReducedMotion()) {
      io = new IntersectionObserver(
        (entries) => {
          entries.forEach((e) => {
            if (e.isIntersecting) {
              e.target.classList.add("is-visible");
              io?.unobserve(e.target);
            }
          });
        },
        { rootMargin: "0px 0px -12% 0px", threshold: 0.15 },
      );
      items.forEach((i) => io?.observe(i));
    } else {
      items.forEach((i) => i.classList.add("is-visible"));
    }

    let raf = 0;
    const update = () => {
      raf = 0;
      const rect = list.getBoundingClientRect();
      const anchor = window.innerHeight * 0.6;
      const progress = Math.min(1, Math.max(0, (anchor - rect.top) / rect.height));
      list.style.setProperty("--nh-tl-progress", progress.toFixed(3));
      items.forEach((item) => {
        const r = item.getBoundingClientRect();
        item.classList.toggle("is-reached", r.top + 28 <= anchor);
      });
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      io?.disconnect();
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [preview]);

  return (
    <section id="cultura" className="nh-section nh-cultura community-subject" data-subject={AREA_SUBJECT.cultura} aria-labelledby="nh-cultura-title">
      <div className="nh-container">
        <div className="nh-section-head">
          <h2 id="nh-cultura-title">Carnaval e história</h2>
          <p className="nh-section-lead">
            O Complexo tem uma das festas de bairro mais fortes de Salvador e uma história
            feita pela própria comunidade.
          </p>
        </div>

        <article className="nh-circuit">
          <div className="nh-circuit-art" aria-hidden="true">
            <span className="nh-circuit-ring nh-circuit-ring--1" />
            <span className="nh-circuit-ring nh-circuit-ring--2" />
            <span className="nh-circuit-ring nh-circuit-ring--3" />
          </div>
          <div className="nh-circuit-body">
            <p className="nh-circuit-kicker">Carnaval de bairro</p>
            <h3 className="nh-circuit-title">Circuito Mestre Bimba</h3>
            <p>
              No Nordeste de Amaralina, a folia faz parte do Carnaval oficial de Salvador. O
              nome homenageia Mestre Bimba, criador da capoeira regional. O percurso fica na
              principal rua do bairro e reúne dezenas de blocos.
            </p>
            <p>
              Em várias edições, a abertura é do{" "}
              <a
                href="https://atarde.com.br/carnaval/nucleo-de-capoeira-faz-abertura-do-carnaval-no-nordeste-de-amaralina-1308726"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Fonte sobre o Nucana: A Tarde (abre em nova aba)"
              >
                Nucana
              </a>
              , núcleo de capoeira que une grupos de Santa Cruz, Vale das Pedrinhas e Chapada
              do Rio Vermelho. O tema do Carnaval 2027 é os 60 anos da Tropicália.
            </p>

            <ul ref={statsRef} className="nh-circuit-stats" aria-label="O Circuito em números">
              {CIRCUIT_STATS.map((s, i) => (
                <li key={s.id} className="nh-circuit-stat" style={{ transitionDelay: `${i * 90}ms` }} data-active={statsActive}>
                  <span className="nh-circuit-stat-value">
                    <CountUp stat={s} active={statsActive} />
                  </span>
                  <span className="nh-circuit-stat-label">{s.label}</span>
                </li>
              ))}
            </ul>
            <p className="nh-circuit-source">
              Números:{" "}
              <a href={STATS_SOURCE_URL} target="_blank" rel="noopener noreferrer" aria-label="Fonte dos números do Circuito: A Tarde (abre em nova aba)">
                A Tarde
              </a>
              , sobre os sete dias de festa.
            </p>

            <Link className="nh-circuit-cta" to={areaPath("agenda")}>Ver os eventos do Complexo</Link>
          </div>
        </article>

        {preview ? (
          <SeeAll to={areaPath("cultura")}>Ver a linha do tempo do Complexo</SeeAll>
        ) : (
          <>
        <div className="nh-timeline-head">
          <h3 className="nh-timeline-title">Linha do tempo</h3>
          <p className="nh-timeline-lead">Da ocupação ao Carnaval oficial: marcos do Complexo, cada um com a sua fonte.</p>
        </div>
        <ol ref={timelineRef} className="nh-tl">
          {TIMELINE.map((m) => (
            <li key={m.id} className={`nh-tl-item nh-tl-item--${m.tag}`} data-reveal>
              <span className="nh-tl-dot" aria-hidden="true" />
              <div className="nh-tl-card">
                <div className="nh-tl-top">
                  <span className="nh-tl-year">{m.when}</span>
                  <span className="nh-tl-tag">{TAG_LABELS[m.tag]}</span>
                </div>
                <h4 className="nh-tl-title">{m.title}</h4>
                <p className="nh-tl-text">{m.text}</p>
                <a
                  className="nh-pop-source"
                  href={m.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`Fonte de ${m.title}: ${m.sourceLabel} (abre em nova aba)`}
                >
                  Fonte: {m.sourceLabel}
                </a>
              </div>
            </li>
          ))}
        </ol>
          </>
        )}
      </div>
    </section>
  );
}
