import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const read = (path: string) => readFileSync(resolve(root, path), "utf8");

const migration = read(
  "supabase/migrations/20261212660000_driver_registration_server_validation.sql",
);
const edge = read("supabase/functions/mobility-rpc/index.ts");

describe("driver registration server validation (motoboy onda 2)", () => {
  it("defines a single private server validator mirroring the client rules", () => {
    expect(migration).toContain("private.mobility_driver_identity_error");
    // CNH: exatamente 11 dígitos
    expect(migration).toContain("^\\d{11}$");
    // Placa antiga e Mercosul
    expect(migration).toContain("^[A-Z]{3}[0-9]{4}$");
    expect(migration).toContain("^[A-Z]{3}[0-9][A-Z][0-9]{2}$");
    // Categorias e tipos fechados
    expect(migration).toContain("('A', 'B', 'AB', 'C', 'D', 'E')");
    expect(migration).toContain("('car', 'motorcycle', 'van', 'truck')");
    // Coerência categoria x veículo
    expect(migration).toContain("v_vehicle_type = 'motorcycle' AND v_category NOT IN ('A', 'AB')");
    expect(migration).toContain("v_vehicle_type = 'truck' AND v_category NOT IN ('C', 'D', 'E')");
    // CNH vencida recusada no servidor
    expect(migration).toContain("A CNH informada está vencida");
    // Validador não é público
    expect(migration).toContain(
      "REVOKE ALL ON FUNCTION private.mobility_driver_identity_error",
    );
  });

  it("validates on the creation RPC before delegating to the profile creator", () => {
    const rpcStart = migration.indexOf(
      "CREATE OR REPLACE FUNCTION public.mobility_rpc_create_driver_profile",
    );
    const rpc = migration.slice(rpcStart);
    expect(rpc).toContain("private.mobility_driver_identity_error(");
    expect(rpc).toContain("private.profile_create_profile_with_extension(");
    expect(rpc.indexOf("private.mobility_driver_identity_error(")).toBeLessThan(
      rpc.indexOf("private.profile_create_profile_with_extension("),
    );
  });

  it("validates the merged state on update_owned_driver_data", () => {
    const fnStart = migration.indexOf(
      "CREATE OR REPLACE FUNCTION public.update_owned_driver_data",
    );
    const fn = migration.slice(fnStart);
    expect(fn).toContain("v_identity_error := private.mobility_driver_identity_error(");
    // Estado fundido: valor enviado vence, senão o gravado
    expect(fn).toContain("ELSE v_current.license_number END");
    expect(fn).toContain("ELSE v_current.vehicle_plate END");
    // Validação acontece antes do UPDATE
    expect(fn.indexOf("v_identity_error := private.mobility_driver_identity_error(")).toBeLessThan(
      fn.indexOf("UPDATE public.driver_data driver"),
    );
    // Grant preservado do estado pausado: só service_role
    expect(fn).toContain(
      "GRANT EXECUTE ON FUNCTION public.update_owned_driver_data(uuid, jsonb)\n  TO service_role;",
    );
    expect(fn).not.toContain("TO authenticated, service_role");
  });

  it("adds NOT VALID format CHECKs on driver_data as defense in depth", () => {
    for (const name of [
      "driver_data_license_number_format",
      "driver_data_license_category_valid",
      "driver_data_vehicle_plate_format",
      "driver_data_vehicle_type_valid",
      "driver_data_category_vehicle_coherence",
      "driver_data_vehicle_year_range",
    ]) {
      expect(migration).toContain(name);
    }
    expect(migration.match(/NOT VALID/g)?.length).toBeGreaterThanOrEqual(6);
  });

  it("edge sanitizer enforces 11-digit CNH, plate pattern and category coherence", () => {
    const sanitizeStart = edge.indexOf(
      "function sanitizeDriverRegistrationExtension",
    );
    const sanitize = edge.slice(sanitizeStart, sanitizeStart + 6000);
    expect(sanitize).toContain("/^\\d{11}$/.test(licenseNumber)");
    expect(sanitize).toContain("/^[A-Z]{3}\\d{4}$/.test(vehiclePlateCompact)");
    expect(sanitize).toContain("/^[A-Z]{3}\\d[A-Z]\\d{2}$/.test(vehiclePlateCompact)");
    expect(sanitize).not.toContain("[A-Z0-9-]{5,10}");
    expect(sanitize).toContain("Invalid license_category for vehicle_type");
    expect(sanitize).toContain('vehicleType === "motorcycle"');
  });
});
