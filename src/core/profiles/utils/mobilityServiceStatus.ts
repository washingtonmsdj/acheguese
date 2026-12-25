export type MobilityServiceStatus =
  | "Não cadastrado"
  | "Cadastro incompleto"
  | "Aguardando aprovação"
  | "Ativo"
  | "Suspenso"
  | "Status desconhecido";

interface DriverDataLike {
  is_suspended?: boolean | null;
  is_verified?: boolean | null;
  license_number?: string | null;
  vehicle_plate?: string | null;
  vehicle_model?: string | null;
  can_do_rides?: boolean | null;
  can_do_delivery?: boolean | null;
}

function hasText(value: unknown): boolean {
  return typeof value === "string" && value.trim().length > 0;
}

function hasCommonRegistrationData(driverData: DriverDataLike): boolean {
  // Documento/veiculo so-espacos nao e fato: nao sustenta "Ativo".
  return (
    hasText(driverData.license_number) &&
    hasText(driverData.vehicle_plate) &&
    hasText(driverData.vehicle_model)
  );
}

function isBooleanOrAbsent(value: unknown): boolean {
  return value === undefined || value === null || typeof value === "boolean";
}

export function getMobilityServiceStatus(params: {
  driverProfileId: string | null;
  driverData: DriverDataLike | null | undefined;
  service: "motorista" | "motoboy";
}): MobilityServiceStatus {
  const { driverProfileId, driverData, service } = params;

  if (service !== "motorista" && service !== "motoboy") {
    return "Status desconhecido";
  }
  if (!hasText(driverProfileId)) return "Não cadastrado";
  // Perfil existe mas o registro nao foi comprovado (leitura ausente/erro):
  // desconhecido, nunca "incompleto" nem "ativo" inventados.
  if (!driverData || typeof driverData !== "object" || Array.isArray(driverData)) {
    return "Status desconhecido";
  }
  if (
    !isBooleanOrAbsent(driverData.is_suspended) ||
    !isBooleanOrAbsent(driverData.is_verified) ||
    !isBooleanOrAbsent(driverData.can_do_rides) ||
    !isBooleanOrAbsent(driverData.can_do_delivery)
  ) {
    return "Status desconhecido";
  }

  if (driverData.is_suspended === true) return "Suspenso";

  // Capacidade desligada para o servico e "nao cadastrado" nele, mesmo com
  // documentos incompletos (completar documento nao habilita o servico).
  if (service === "motorista" && driverData.can_do_rides === false) {
    return "Não cadastrado";
  }
  if (service === "motoboy" && driverData.can_do_delivery !== true) {
    return "Não cadastrado";
  }

  if (!hasCommonRegistrationData(driverData)) return "Cadastro incompleto";
  if (driverData.is_verified === true) return "Ativo";
  return "Aguardando aprovação";
}
