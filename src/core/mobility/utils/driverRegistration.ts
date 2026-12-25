import { PublicIdentityService } from "@/core/public-identity";
import { BUSINESS_RULES } from "@/core/mobility/constants";
import {
  canVehicleCarryPassengers,
  PASSENGER_VEHICLE_REQUIRED_MESSAGE,
} from "@/core/mobility/core/VehicleServicePolicy";

export const DRIVER_LICENSE_CATEGORIES = ["A", "B", "AB", "C", "D", "E"] as const;
export const DRIVER_VEHICLE_TYPES = ["car", "motorcycle", "van", "truck"] as const;
export const BRAZIL_STATE_OPTIONS = [
  "AC",
  "AL",
  "AP",
  "AM",
  "BA",
  "CE",
  "DF",
  "ES",
  "GO",
  "MA",
  "MT",
  "MS",
  "MG",
  "PA",
  "PB",
  "PR",
  "PE",
  "PI",
  "RJ",
  "RN",
  "RS",
  "RO",
  "RR",
  "SC",
  "SP",
  "SE",
  "TO",
] as const;

export type DriverLicenseCategory = (typeof DRIVER_LICENSE_CATEGORIES)[number];
export type DriverVehicleType = (typeof DRIVER_VEHICLE_TYPES)[number];
export type BrazilStateCode = (typeof BRAZIL_STATE_OPTIONS)[number];

export interface DriverRegistrationInput {
  name: string;
  licenseNumber: string;
  licenseCategory: DriverLicenseCategory;
  licenseExpiry: string;
  licenseState: string;
  vehicleType: DriverVehicleType;
  vehiclePlate: string;
  vehicleModel: string;
  vehicleYear: number;
  vehicleColor: string;
  city?: string;
  avatarUrl?: string;
  bio?: string;
  capabilities?: {
    can_do_delivery?: boolean;
    can_do_rides?: boolean;
  };
}

export interface DriverRegistrationFormValues {
  name: string;
  licenseNumber: string;
  licenseCategory: DriverLicenseCategory;
  licenseExpiry: string;
  licenseState: string;
  vehicleType: DriverVehicleType;
  vehiclePlate: string;
  vehicleModel: string;
  vehicleYear: string;
  vehicleColor: string;
}

export interface DriverRegistrationDefaults {
  name?: string | null;
  city?: string | null;
  avatarUrl?: string | null;
  state?: string | null;
  vehicleType?: DriverVehicleType;
}

export interface DriverProfileCreatePayload {
  handle: string;
  displayName: string;
  avatarUrl?: string;
  bio: string;
  extensionData: Record<string, unknown>;
}

export const DRIVER_MAX_VEHICLE_YEAR = Math.max(
  BUSINESS_RULES.MAX_VEHICLE_YEAR,
  new Date().getFullYear() + 1,
);

export function createDriverRegistrationFormValues(
  defaults: DriverRegistrationDefaults = {},
): DriverRegistrationFormValues {
  return {
    name: defaults.name?.trim() ?? "",
    licenseNumber: "",
    licenseCategory: defaults.vehicleType === "motorcycle" ? "A" : "B",
    licenseExpiry: "",
    licenseState: defaults.state?.trim()?.toUpperCase() ?? "",
    vehicleType: defaults.vehicleType ?? "car",
    vehiclePlate: "",
    vehicleModel: "",
    vehicleYear: "",
    vehicleColor: "",
  };
}

export function parseDriverRegistrationForm(
  values: DriverRegistrationFormValues,
  defaults: DriverRegistrationDefaults = {},
): DriverRegistrationInput {
  return {
    name: values.name.trim(),
    licenseNumber: sanitizeLicenseNumber(values.licenseNumber),
    licenseCategory: values.licenseCategory,
    licenseExpiry: values.licenseExpiry,
    licenseState: values.licenseState.trim().toUpperCase(),
    vehicleType: values.vehicleType,
    vehiclePlate: sanitizeVehiclePlate(values.vehiclePlate),
    vehicleModel: values.vehicleModel.trim(),
    vehicleYear: Number(values.vehicleYear),
    vehicleColor: values.vehicleColor.trim(),
    city: defaults.city?.trim() ?? undefined,
    avatarUrl: defaults.avatarUrl?.trim() ?? undefined,
  };
}

export function sanitizeLicenseNumber(value: string): string {
  return value.replace(/\D/g, "");
}

export function sanitizeVehiclePlate(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9-]/g, "");
}

export function validateDriverRegistrationInput(input: DriverRegistrationInput): void {
  if (!input.name) {
    throw new Error("Nome completo é obrigatório");
  }

  if (!input.licenseNumber) {
    throw new Error("Número da CNH é obrigatório");
  }

  if (!/^\d{11}$/.test(input.licenseNumber)) {
    throw new Error("Número da CNH deve ter 11 dígitos");
  }

  if (!input.licenseCategory) {
    throw new Error("Categoria da CNH é obrigatória");
  }

  if (!DRIVER_LICENSE_CATEGORIES.includes(input.licenseCategory)) {
    throw new Error("Categoria da CNH inválida");
  }

  const expiryState = resolveDriverLicenseExpiryState(input.licenseExpiry);
  if (expiryState === "missing") {
    throw new Error("Validade da CNH é obrigatória");
  }
  if (expiryState === "invalid") {
    throw new Error("Validade da CNH inválida");
  }
  if (expiryState === "expired") {
    throw new Error("A CNH informada está vencida");
  }

  if (!input.licenseState) {
    throw new Error("UF da CNH é obrigatória");
  }

  if (!BRAZIL_STATE_OPTIONS.includes(input.licenseState as BrazilStateCode)) {
    throw new Error("UF da CNH inválida");
  }

  if (!input.vehiclePlate) {
    throw new Error("Placa do veículo é obrigatória");
  }

  if (!isValidVehiclePlate(input.vehiclePlate)) {
    throw new Error("Placa do veículo inválida");
  }

  if (!input.vehicleModel) {
    throw new Error("Modelo do veículo é obrigatório");
  }

  if (!input.vehicleYear || Number.isNaN(input.vehicleYear)) {
    throw new Error("Ano do veículo é obrigatório");
  }

  if (!Number.isInteger(input.vehicleYear)) {
    throw new Error("Ano do veículo inválido");
  }

  if (
    input.vehicleYear < BUSINESS_RULES.MIN_VEHICLE_YEAR ||
    input.vehicleYear > DRIVER_MAX_VEHICLE_YEAR
  ) {
    throw new Error("Ano do veículo inválido");
  }

  if (!input.vehicleColor) {
    throw new Error("Cor do veículo é obrigatória");
  }

  if (!DRIVER_VEHICLE_TYPES.includes(input.vehicleType)) {
    throw new Error("Tipo de veículo inválido");
  }

  // Mesmo default do payload: sem modo explícito, o cadastro é de motorista.
  const wantsPassengerRides = input.capabilities?.can_do_rides ?? true;
  if (wantsPassengerRides && !canVehicleCarryPassengers(input.vehicleType)) {
    throw new Error(PASSENGER_VEHICLE_REQUIRED_MESSAGE);
  }

  if (!isLicenseCategoryAllowedForVehicle(input.licenseCategory, input.vehicleType)) {
    throw new Error(
      input.vehicleType === "motorcycle"
        ? "Para moto, a CNH precisa ser categoria A ou AB"
        : "A categoria da CNH não permite conduzir este veículo",
    );
  }
}

export type DriverLicenseExpiryState =
  | "valid"
  | "expired"
  | "missing"
  | "invalid";

/**
 * Estado da validade da CNH a partir do valor gravado (data ISO
 * `YYYY-MM-DD`, mesmo contrato do validador do servidor da onda 2:
 * vencida somente quando a data é anterior a hoje — o dia do
 * vencimento ainda é válido). SSOT da regra: o cadastro usa na
 * escrita e os portões operacionais usam na leitura, porque a
 * aprovação é um retrato no tempo e a CNH continua vencendo depois
 * dela. Ausente ou ilegível é fail-closed (nunca "válida").
 */
export function resolveDriverLicenseExpiryState(
  licenseExpiry: string | null | undefined,
  now: Date = new Date(),
): DriverLicenseExpiryState {
  if (licenseExpiry === null || licenseExpiry === undefined) {
    return "missing";
  }
  const value = licenseExpiry.trim();
  if (!value) return "missing";

  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return "invalid";

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const expiryDate = new Date(year, month - 1, day);
  if (
    expiryDate.getFullYear() !== year ||
    expiryDate.getMonth() !== month - 1 ||
    expiryDate.getDate() !== day
  ) {
    return "invalid";
  }

  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return expiryDate < today ? "expired" : "valid";
}

export function isDriverLicenseCurrentlyValid(
  licenseExpiry: string | null | undefined,
  now: Date = new Date(),
): boolean {
  return resolveDriverLicenseExpiryState(licenseExpiry, now) === "valid";
}

export function isValidVehiclePlate(value: string): boolean {
  const compact = value.toUpperCase().replace(/-/g, "");
  // Placa antiga (ABC1234) ou Mercosul (ABC1D23).
  return /^[A-Z]{3}\d{4}$/.test(compact) || /^[A-Z]{3}\d[A-Z]\d{2}$/.test(compact);
}

export function isLicenseCategoryAllowedForVehicle(
  category: DriverLicenseCategory,
  vehicleType: DriverVehicleType,
): boolean {
  switch (vehicleType) {
    case "motorcycle":
      return category === "A" || category === "AB";
    case "car":
    case "van":
      return category !== "A";
    case "truck":
      return category === "C" || category === "D" || category === "E";
    default:
      return false;
  }
}

export async function buildDriverProfileCreatePayload(
  input: DriverRegistrationInput,
): Promise<DriverProfileCreatePayload> {
  validateDriverRegistrationInput(input);

  const preferredHandle = buildPreferredDriverHandle(input.name);
  const handle = await resolveAvailableDriverHandle(preferredHandle);

  // ✅ Usar bio customizada se fornecida, senão usar padrão
  const bio = input.bio || (input.city ? `Motorista em ${input.city}` : "Motorista cadastrado");

  return {
    handle,
    displayName: input.name,
    avatarUrl: input.avatarUrl,
    bio,
    extensionData: {
      license_number: input.licenseNumber,
      license_category: input.licenseCategory,
      license_expiry: input.licenseExpiry,
      license_state: input.licenseState,
      vehicle_type: input.vehicleType,
      vehicle_plate: input.vehiclePlate,
      vehicle_model: input.vehicleModel,
      vehicle_year: input.vehicleYear,
      vehicle_color: input.vehicleColor,
      // Estado de verificação/assinatura é server-owned.
      // O modal genérico representa "Motorista"; Motoboy envia capabilities
      // explícitas na página dedicada.
      can_do_delivery: input.capabilities?.can_do_delivery ?? false,
      can_do_rides: input.capabilities?.can_do_rides ?? true,
    },
  };
}

export function buildPreferredDriverHandle(name: string): string {
  const normalized = PublicIdentityService.normalize(`${name} motorista`, "profile");
  if (!normalized) {
    throw new Error("Não foi possível gerar um identificador público para o motorista");
  }
  return normalized;
}

async function resolveAvailableDriverHandle(preferredHandle: string): Promise<string> {
  const availability = await PublicIdentityService.checkAvailability({
    identifier: preferredHandle,
    entityType: "profile",
  });

  if (availability.status === "available") {
    return preferredHandle;
  }

  if (availability.suggestion) {
    const suggestionAvailability = await PublicIdentityService.checkAvailability({
      identifier: availability.suggestion,
      entityType: "profile",
    });

    if (suggestionAvailability.status === "available") {
      return availability.suggestion;
    }
  }

  throw new Error(
    availability.message ||
      `Identificador público "${preferredHandle}" indisponível para o perfil de motorista`,
  );
}
