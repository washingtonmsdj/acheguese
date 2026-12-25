import {
  ChevronRight,
  FileText,
  Package,
  Power,
  Route,
  Settings,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { Link } from "react-router-dom";

import { useDriverProfileIdentity } from "@/core/mobility/hooks";
import { useAppUrls } from "@/core/routing/hooks/useAppUrls";
import type { DriverService } from "@/modules/mobility/components/driver/DriverServiceGuard";

interface PanelLink {
  icon: LucideIcon;
  title: string;
  detail: string;
  to: string;
}

/** Início do painel de quem trabalha: o que dá para fazer agora, sem número inventado. */
export default function PainelCondutorPage({ service }: { service: DriverService }) {
  const urls = useAppUrls().profile.mobilidade;
  const { driverData } = useDriverProfileIdentity({ queryScope: "central-driver-guard" });
  const isApproved = driverData?.background_check_status === "approved";
  const isDriver = service === "motorista";
  const paths = urls[service];

  const links: PanelLink[] = [
    {
      icon: Power,
      title: "Disponibilidade",
      detail: "Ligue para receber pedidos perto de você",
      to: paths.disponibilidade,
    },
    isDriver
      ? {
          icon: Route,
          title: "Corridas",
          detail: "Pedidos, corrida atual e histórico",
          to: urls.motorista.corridas,
        }
      : {
          icon: Package,
          title: "Entregas",
          detail: "Pedidos, entrega atual e histórico",
          to: urls.motoboy.entregas,
        },
    { icon: Wallet, title: "Ganhos", detail: "O que você recebeu", to: paths.ganhos },
    { icon: FileText, title: "Cadastro", detail: "Documentos e veículo", to: paths.cadastro },
    { icon: Settings, title: "Configurações", detail: "Como e onde você trabalha", to: paths.configuracoes },
  ];

  return (
    <div className="mx-auto w-full max-w-xl">
      <h1 className="mb-0 mt-0 text-2xl font-semibold tracking-tight">
        {isDriver ? "Suas corridas" : "Suas entregas"}
      </h1>
      <p className="mb-0 mt-1 text-muted-foreground">
        {isApproved
          ? "Cadastro aprovado."
          : "Seu cadastro está em verificação."}
      </p>
      <ul className="m-0 mt-4 list-none divide-y divide-border p-0">
        {links.map(({ icon: Icon, title, detail, to }) => (
          <li key={to}>
            <Link to={to} className="flex min-h-16 items-center gap-4 py-2">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-accent text-primary">
                <Icon className="h-5 w-5" aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <strong className="block font-medium">{title}</strong>
                <span className="block text-sm text-muted-foreground">{detail}</span>
              </span>
              <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
