import { DriverProfileLayout } from "@/core/mobility/components/driver";
import { useDriverProfileIdentity } from "@/core/mobility/hooks";
import { ErrorState } from "@/modules/mobility/components/ErrorState";
import CriarMotoristaPage from "./CriarMotoristaPage";

interface CadastroCondutorPageProps {
  service: "motorista" | "motoboy";
}

/**
 * Porta do cadastro de condutor na Central: quem ainda não tem cadastro
 * recebe o formulário; quem já tem confere os dados. Falha de leitura não é
 * tratada como "sem cadastro", para ninguém se cadastrar duas vezes.
 */
export default function CadastroCondutorPage({
  service,
}: CadastroCondutorPageProps) {
  const { isRegistered, isLoading, error, refetch } = useDriverProfileIdentity({
    queryScope: "central-driver-registration",
  });

  if (isLoading) {
    return (
      <div
        className="h-72 animate-pulse rounded-2xl border border-border bg-card"
        role="status"
        aria-label="Carregando seu cadastro"
      />
    );
  }

  if (error) {
    return (
      <ErrorState
        error={error instanceof Error ? error : new Error(String(error))}
        onRetry={() => void refetch()}
        title="Não deu para abrir seu cadastro"
        description="Confira a internet e tente de novo."
      />
    );
  }

  return isRegistered ? (
    <DriverProfileLayout service={service} />
  ) : (
    <CriarMotoristaPage driverType={service} />
  );
}
