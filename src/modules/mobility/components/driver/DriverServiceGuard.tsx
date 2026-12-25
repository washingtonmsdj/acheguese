import { Outlet } from "react-router-dom";

import { useDriverProfileIdentity } from "@/core/mobility/hooks";
import { useAppUrls } from "@/core/routing/hooks/useAppUrls";
import { NoticeLoading, NoticePage } from "@/shared/components/states/NoticePage";

export type DriverService = "motorista" | "motoboy";

/**
 * Porta do lado de quem trabalha: só passa quem tem cadastro de condutor para
 * o serviço da rota. Quem não tem recebe o caminho do cadastro.
 */
export default function DriverServiceGuard({ service }: { service: DriverService }) {
  const registrationPath = useAppUrls().profile.mobilidade[service].cadastro;
  const { driverData, isRegistered, isLoading } = useDriverProfileIdentity({
    queryScope: "central-driver-guard",
  });

  if (isLoading) return <NoticeLoading label="Abrindo seu painel…" />;

  if (!isRegistered || !driverData) {
    return (
      <NoticePage
        title={service === "motorista" ? "Dirija no seu bairro" : "Faça entregas no seu bairro"}
        primary={{ label: "Fazer cadastro", to: registrationPath }}
      >
        Você ainda não tem cadastro para este serviço.
      </NoticePage>
    );
  }

  const isEnabled =
    service === "motorista"
      ? driverData.can_do_rides !== false
      : driverData.can_do_delivery === true;

  if (!isEnabled) {
    return (
      <NoticePage
        title={
          service === "motorista"
            ? "Seu cadastro ainda não leva passageiros"
            : "Seu cadastro ainda não faz entregas"
        }
        primary={{ label: "Atualizar cadastro", to: registrationPath }}
      >
        Atualize o cadastro para trabalhar também neste serviço.
      </NoticePage>
    );
  }

  return <Outlet />;
}
