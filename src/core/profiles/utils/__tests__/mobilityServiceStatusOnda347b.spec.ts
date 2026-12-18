import { describe, expect, it } from "vitest";
import { getMobilityServiceStatus } from "../mobilityServiceStatus";

const complete = {
  is_suspended: false,
  is_verified: true,
  license_number: "12345678901",
  vehicle_plate: "ABC1D23",
  vehicle_model: "Moto",
  can_do_rides: true,
  can_do_delivery: true,
};

describe("getMobilityServiceStatus onda347b", () => {
  it("ativo provado continua ativo nos dois servicos", () => {
    expect(getMobilityServiceStatus({ driverProfileId: "p1", driverData: complete, service: "motorista" })).toBe("Ativo");
    expect(getMobilityServiceStatus({ driverProfileId: "p1", driverData: complete, service: "motoboy" })).toBe("Ativo");
  });

  it("documento so-espacos nao sustenta ativo", () => {
    for (const field of ["license_number", "vehicle_plate", "vehicle_model"] as const) {
      expect(getMobilityServiceStatus({
        driverProfileId: "p1",
        driverData: { ...complete, [field]: "   " },
        service: "motorista",
      })).toBe("Cadastro incompleto");
    }
  });

  it("perfil sem registro comprovado e desconhecido, nao incompleto", () => {
    expect(getMobilityServiceStatus({ driverProfileId: "p1", driverData: null, service: "motorista" })).toBe("Status desconhecido");
    expect(getMobilityServiceStatus({ driverProfileId: "p1", driverData: undefined, service: "motoboy" })).toBe("Status desconhecido");
  });

  it("booleano fora do contrato e desconhecido, nunca coagido", () => {
    const bad = { ...complete, is_suspended: "false" } as never;
    expect(getMobilityServiceStatus({ driverProfileId: "p1", driverData: bad, service: "motorista" })).toBe("Status desconhecido");
    const badVerified = { ...complete, is_verified: "true" } as never;
    expect(getMobilityServiceStatus({ driverProfileId: "p1", driverData: badVerified, service: "motorista" })).toBe("Status desconhecido");
  });

  it("capacidade desligada vence documento incompleto", () => {
    expect(getMobilityServiceStatus({
      driverProfileId: "p1",
      driverData: { ...complete, can_do_rides: false, license_number: null },
      service: "motorista",
    })).toBe("Não cadastrado");
    expect(getMobilityServiceStatus({
      driverProfileId: "p1",
      driverData: { ...complete, can_do_delivery: null, vehicle_plate: null },
      service: "motoboy",
    })).toBe("Não cadastrado");
  });

  it("suspenso provado e id em branco", () => {
    expect(getMobilityServiceStatus({ driverProfileId: "p1", driverData: { ...complete, is_suspended: true }, service: "motorista" })).toBe("Suspenso");
    expect(getMobilityServiceStatus({ driverProfileId: "  ", driverData: complete, service: "motorista" })).toBe("Não cadastrado");
    expect(getMobilityServiceStatus({ driverProfileId: null, driverData: complete, service: "motorista" })).toBe("Não cadastrado");
  });
});
