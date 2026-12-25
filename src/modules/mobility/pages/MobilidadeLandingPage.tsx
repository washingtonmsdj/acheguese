import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Bike, Car, ChevronRight, Package, Store } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useTerritoryLabels } from "@/core/location";
import type { ResolvedTerritory } from "@/core/routing/hooks/useResolveTerritoryFromUrl";
import { moduleSeoRobots } from "@/core/routing/seo/territorialSeoPolicy";
import {
  MobilityScope,
  ServiceTabs,
  TripPath,
} from "@/modules/mobility/components/identity";
import { useMobilityUrls } from "@/modules/mobility/hooks/useMobilityUrls";
import { SEO } from "@/shared/components/seo/SEO";
import { Button } from "@/shared/components/ui/button";
import { buildPublicAbsoluteUrl } from "@/shared/config/publicAppOrigin";
import { generateBreadcrumbSchema } from "@/shared/utils/seo/jsonLd";

/**
 * MobilidadeLandingPage - entrada canonica do modulo de mobilidade.
 * SSOT: navega por useMobilityUrls e separa passageiro, motorista e motoboy.
 */

interface MobilidadeLandingPageProps {
  resolved?: ResolvedTerritory;
}

type Order = "ir" | "enviar";

const ORDER_OPTIONS = [
  { value: "ir", label: "Corrida", icon: Car },
  { value: "enviar", label: "Entrega", icon: Package },
] as const;

const STEPS: Record<Order, readonly { title: string; text: string }[]> = {
  ir: [
    {
      title: "Pedido",
      text: "Diga de onde e para onde. O valor aparece antes.",
    },
    {
      title: "Embarque",
      text: "Confira nome e placa antes de entrar. Se houver código, diga só a quem vai dirigir.",
    },
    {
      title: "Chegada",
      text: "Você paga direto a quem dirigiu e avalia a viagem.",
    },
  ],
  enviar: [
    {
      title: "Pedido",
      text: "Diga o que vai, de onde e para quem. O valor aparece antes.",
    },
    {
      title: "Coleta",
      text: "Quem entrega confirma que pegou o pacote com você.",
    },
    {
      title: "Entrega",
      text: "A entrega é confirmada com código e fica registrada.",
    },
  ],
};

const SAFETY = [
  {
    title: "Passageiro só de carro",
    text: "Moto faz entrega. Ninguém viaja na garupa pelo Achegue-se.",
  },
  {
    title: "Condutor verificado",
    text: "Documento e carteira são conferidos antes da primeira corrida.",
  },
  {
    title: "Seu endereço fica protegido",
    text: "Quem recebe a oferta vê só a região. O endereço exato aparece depois do aceite.",
  },
] as const;

export default function MobilidadeLandingPage({
  resolved,
}: MobilidadeLandingPageProps) {
  const navigate = useNavigate();
  const mobilityUrls = useMobilityUrls();
  const territoryLabels = useTerritoryLabels(resolved);
  const [order, setOrder] = useState<Order>("ir");

  const territoryName = useMemo(() => {
    return territoryLabels.name || "sua região";
  }, [territoryLabels]);

  // Onda SEO 19: robots pelo gate do modulo (moduleSeoRobots) e canonical
  // pela home real do modulo (useMobilityUrls); a trilha estruturada so sai
  // com o modulo indexavel (ondas 16/17).
  const mobilityRobots = moduleSeoRobots("mobility");
  const mobilityBreadcrumbSchema = mobilityRobots.startsWith("index")
    ? generateBreadcrumbSchema([
        { name: "Início", url: buildPublicAbsoluteUrl("/") },
        {
          name: "Mobilidade",
          url: buildPublicAbsoluteUrl(mobilityUrls.home),
        },
      ])
    : undefined;

  const goToOrder = () => navigate(`${mobilityUrls.passenger}?pedido=${order}`);
  const isDelivery = order === "enviar";

  const workers: readonly {
    icon: LucideIcon;
    title: string;
    text: string;
    to: string;
  }[] = [
    {
      icon: Car,
      title: "Quero dirigir",
      text: "De carro, levando passageiros.",
      to: mobilityUrls.motorista.home,
    },
    {
      icon: Bike,
      title: "Quero entregar",
      text: "De moto ou de carro, sem levar passageiro.",
      to: mobilityUrls.motoboy.home,
    },
    {
      icon: Store,
      title: "Tenho uma loja",
      text: "Peça entregador para os pedidos da sua empresa.",
      to: "/central/empresas",
    },
  ];

  return (
    <MobilityScope
      service={isDelivery ? "entrega" : "carro"}
      className="min-h-full w-full bg-background"
    >
      <SEO
        title={`Mobilidade em ${territoryName}`}
        description="Corridas de carro e entregas entre vizinhos, com condutor verificado e valor antes do pedido."
        url={mobilityUrls.home}
        robots={mobilityRobots}
        structuredData={mobilityBreadcrumbSchema}
      />

      <div className="mx-auto grid max-w-5xl gap-x-16 gap-y-10 px-4 py-5 sm:px-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:py-14">
        <section aria-labelledby="mobilidade-titulo">
          <h1
            id="mobilidade-titulo"
            className="text-xl font-semibold tracking-tight text-foreground"
          >
            Mobilidade em {territoryName}
          </h1>
          <div className="mb-4 mt-1">
            <ServiceTabs<Order>
              value={order}
              onChange={setOrder}
              options={ORDER_OPTIONS}
            />
          </div>
          <TripPath>
            {[
              isDelivery ? "Buscar em" : "Saindo de",
              isDelivery ? "Levar para" : "Indo para",
            ].map((label) => (
              <button
                key={label}
                type="button"
                onClick={goToOrder}
                className="block w-full text-left"
              >
                <span className="block text-sm text-muted-foreground">
                  {label}
                </span>
                <span className="block text-base text-muted-foreground">
                  Rua, número e bairro
                </span>
              </button>
            ))}
          </TripPath>
          <Button
            className="mt-3 h-12 w-full rounded-xl text-base font-semibold"
            onClick={goToOrder}
          >
            {isDelivery ? "Pedir entrega" : "Pedir corrida"}
          </Button>
          <p className="mt-2 text-center text-sm text-muted-foreground">
            Você vê o valor antes de confirmar.
          </p>
        </section>

        <section aria-labelledby="mobilidade-passos">
          <h2 id="mobilidade-passos" className="text-lg font-semibold">
            Do pedido à {isDelivery ? "entrega" : "chegada"}
          </h2>
          <ol className="mt-5">
            {STEPS[order].map((step, index) => (
              <li key={step.title} className="relative flex gap-4 pb-6 last:pb-0">
                {index < STEPS[order].length - 1 ? (
                  <span
                    className="absolute -bottom-1 left-[0.34375rem] top-6 w-0.5 rounded-full bg-primary"
                    aria-hidden="true"
                  />
                ) : null}
                <span
                  className="mt-1.5 h-[0.8125rem] w-[0.8125rem] shrink-0 rounded-full bg-primary"
                  aria-hidden="true"
                />
                <div>
                  <h3 className="text-base font-medium">{step.title}</h3>
                  <p className="mt-0.5 text-[0.9375rem] text-muted-foreground">
                    {step.text}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section aria-labelledby="mobilidade-seguranca">
          <h2 id="mobilidade-seguranca" className="text-lg font-semibold">
            Regras que protegem você
          </h2>
          <dl className="mt-4 divide-y divide-border border-y border-border">
            {SAFETY.map((rule) => (
              <div key={rule.title} className="py-3">
                <dt className="text-base font-medium">{rule.title}</dt>
                <dd className="mt-0.5 text-[0.9375rem] text-muted-foreground">
                  {rule.text}
                </dd>
              </div>
            ))}
          </dl>
        </section>

        <section aria-labelledby="mobilidade-trabalho">
          <h2 id="mobilidade-trabalho" className="text-lg font-semibold">
            Trabalhe com a gente
          </h2>
          <ul className="mt-4 divide-y divide-border border-y border-border">
            {workers.map((worker) => (
              <li key={worker.title}>
                <Link
                  to={worker.to}
                  className="flex min-h-16 items-center gap-4 py-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <worker.icon
                    className="h-5 w-5 shrink-0 text-primary"
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block text-base font-medium text-foreground">
                      {worker.title}
                    </span>
                    <span className="block text-sm text-muted-foreground">
                      {worker.text}
                    </span>
                  </span>
                  <ChevronRight
                    className="h-5 w-5 shrink-0 text-muted-foreground"
                    aria-hidden="true"
                  />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </MobilityScope>
  );
}
