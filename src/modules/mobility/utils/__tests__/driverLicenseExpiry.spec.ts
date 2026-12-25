import { describe, expect, it } from "vitest";
import {
  isDriverLicenseCurrentlyValid,
  resolveDriverLicenseExpiryState,
  validateDriverRegistrationInput,
} from "@/core/mobility/utils/driverRegistration";

// Meiodia local de 12/06/2030: longe de qualquer virada de dia/fuso.
const NOW = new Date(2030, 5, 12, 12, 0, 0);

describe("resolveDriverLicenseExpiryState (motoboy onda 6)", () => {
  it("aceita validade futura e o proprio dia do vencimento", () => {
    expect(resolveDriverLicenseExpiryState("2030-06-13", NOW)).toBe("valid");
    expect(resolveDriverLicenseExpiryState("2030-06-12", NOW)).toBe("valid");
    expect(isDriverLicenseCurrentlyValid("2030-06-12", NOW)).toBe(true);
  });

  it("marca vencida a data anterior a hoje", () => {
    expect(resolveDriverLicenseExpiryState("2030-06-11", NOW)).toBe("expired");
    expect(resolveDriverLicenseExpiryState("2020-01-01", NOW)).toBe("expired");
    expect(isDriverLicenseCurrentlyValid("2030-06-11", NOW)).toBe(false);
  });

  it("ausencia e missing, nunca valida (fail-closed)", () => {
    expect(resolveDriverLicenseExpiryState(null, NOW)).toBe("missing");
    expect(resolveDriverLicenseExpiryState(undefined, NOW)).toBe("missing");
    expect(resolveDriverLicenseExpiryState("", NOW)).toBe("missing");
    expect(resolveDriverLicenseExpiryState("   ", NOW)).toBe("missing");
    expect(isDriverLicenseCurrentlyValid(null, NOW)).toBe(false);
  });

  it("valor ilegivel e invalid, nunca valido (fail-closed)", () => {
    expect(resolveDriverLicenseExpiryState("12/06/2030", NOW)).toBe("invalid");
    expect(resolveDriverLicenseExpiryState("2030-6-12", NOW)).toBe("invalid");
    expect(resolveDriverLicenseExpiryState("2030-06-12T00:00:00Z", NOW)).toBe(
      "invalid",
    );
    expect(resolveDriverLicenseExpiryState("amanha", NOW)).toBe("invalid");
    expect(isDriverLicenseCurrentlyValid("amanha", NOW)).toBe(false);
  });

  it("data inexistente no calendario e invalid (sem rollover do Date)", () => {
    expect(resolveDriverLicenseExpiryState("2030-02-31", NOW)).toBe("invalid");
    expect(resolveDriverLicenseExpiryState("2030-13-01", NOW)).toBe("invalid");
    expect(resolveDriverLicenseExpiryState("2030-00-10", NOW)).toBe("invalid");
  });

  it("espacos ao redor sao tolerados como no restante do cadastro", () => {
    expect(resolveDriverLicenseExpiryState(" 2030-06-13 ", NOW)).toBe("valid");
  });
});

describe("validateDriverRegistrationInput usa a mesma regra (SSOT)", () => {
  const base = {
    name: "Carlos Motoboy",
    licenseNumber: "12345678900",
    licenseCategory: "A" as const,
    licenseState: "BA",
    vehicleType: "motorcycle" as const,
    capabilities: { can_do_rides: false, can_do_delivery: true },
    vehiclePlate: "ABC1D23",
    vehicleModel: "CG 160",
    vehicleYear: 2024,
    vehicleColor: "preta",
  };

  it("mensagens do cadastro seguem as mesmas para cada estado", () => {
    expect(() =>
      validateDriverRegistrationInput({ ...base, licenseExpiry: "" }),
    ).toThrow("Validade da CNH é obrigatória");
    expect(() =>
      validateDriverRegistrationInput({ ...base, licenseExpiry: "31/12/2030" }),
    ).toThrow("Validade da CNH inválida");
    expect(() =>
      validateDriverRegistrationInput({ ...base, licenseExpiry: "2020-01-01" }),
    ).toThrow("A CNH informada está vencida");
    expect(() =>
      validateDriverRegistrationInput({ ...base, licenseExpiry: "2031-01-01" }),
    ).not.toThrow();
  });
});
