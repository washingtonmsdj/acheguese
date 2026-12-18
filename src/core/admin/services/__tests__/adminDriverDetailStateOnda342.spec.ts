import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  documentsVerifiedLabel,
  driverMetricLabel,
  driverModalityLabel,
  driverRateLabel,
  normalizeAdminDriverDetail,
  type AdminDriverDetailRow,
  type AdminDriverPresenceInput,
} from "../adminDriverDetailState";

const row = (
  overrides: Partial<AdminDriverDetailRow> = {},
): AdminDriverDetailRow => ({
  profile_id: "driver-1",
  license_number: "123",
  license_category: "B",
  license_expiry: "2030-01-01",
  license_state: "BA",
  vehicle_type: "carro",
  vehicle_plate: "ABC1D23",
  vehicle_model: "Modelo",
  vehicle_year: 2022,
  vehicle_color: "prata",
  documents_verified: null,
  documents_verified_at: null,
  background_check_status: null,
  background_check_date: null,
  rating: null,
  total_rides: null,
  total_rides_completed: null,
  total_rides_cancelled: null,
  acceptance_rate: null,
  cancellation_rate: null,
  can_do_rides: null,
  can_do_delivery: null,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-02T00:00:00Z",
  ...overrides,
});

const presence = (
  overrides: Partial<AdminDriverPresenceInput> = {},
): AdminDriverPresenceInput => ({
  profile_id: "driver-1",
  is_online: true,
  is_available: false,
  current_lat: -12.97,
  current_lng: -38.5,
  last_location_update: "2026-01-02T00:00:00Z",
  last_seen_at: "2026-01-02T00:00:00Z",
  active_ride_id: null,
  active_ride_mode: null,
  ...overrides,
});

describe("onda342a admin-usuarios: detalhe do motorista honesto", () => {
  it("desconhecido não vira 0/false/pendente; zero e false provados ficam", () => {
    const unknown = normalizeAdminDriverDetail("driver-1", row(), []);
    expect(unknown.total_rides).toBeNull();
    expect(unknown.acceptance_rate).toBeNull();
    expect(unknown.documents_verified).toBeNull();
    expect(unknown.can_do_rides).toBeNull();
    expect(unknown.is_online).toBeNull();
    expect(unknown.is_available).toBeNull();
    expect(driverMetricLabel(unknown.total_rides)).toBe("N/A");
    expect(driverRateLabel(unknown.acceptance_rate)).toBe("N/A");
    expect(documentsVerifiedLabel(unknown.documents_verified)).toBe(
      "Verificação desconhecida",
    );
    expect(driverModalityLabel(null, null)).toBe("Desconhecida");

    const proven = normalizeAdminDriverDetail(
      "driver-1",
      row({
        total_rides: 0,
        acceptance_rate: 0,
        documents_verified: false,
        can_do_rides: false,
        can_do_delivery: false,
      }),
      [presence({ is_online: false })],
    );
    expect(proven.total_rides).toBe(0);
    expect(driverMetricLabel(proven.total_rides)).toBe("0");
    expect(driverRateLabel(proven.acceptance_rate)).toBe("0%");
    expect(documentsVerifiedLabel(proven.documents_verified)).toBe(
      "Documentos pendentes",
    );
    expect(driverModalityLabel(false, false)).toBe("Não habilitada");
    expect(proven.is_online).toBe(false);
  });

  it("valor fora do contrato vira desconhecido, nunca número inventado", () => {
    const detail = normalizeAdminDriverDetail(
      "driver-1",
      row({
        rating: 99,
        total_rides: -1,
        total_rides_completed: 1.5,
        total_rides_cancelled: "3",
        acceptance_rate: 101,
        cancellation_rate: Number.NaN,
        documents_verified: "sim",
        can_do_rides: 1,
        vehicle_year: 0,
      }),
      [presence({ is_online: "online", current_lat: 999 })],
    );
    expect(detail.rating).toBeNull();
    expect(detail.total_rides).toBeNull();
    expect(detail.total_rides_completed).toBeNull();
    expect(detail.total_rides_cancelled).toBeNull();
    expect(detail.acceptance_rate).toBeNull();
    expect(detail.cancellation_rate).toBeNull();
    expect(detail.documents_verified).toBeNull();
    expect(detail.can_do_rides).toBeNull();
    expect(detail.vehicle_year).toBeNull();
    expect(detail.is_online).toBeNull();
    expect(detail.current_lat).toBeNull();
    expect(detail.current_lng).toBeNull();
  });

  it("modalidade provada não esconde a outra habilitação", () => {
    expect(driverModalityLabel(true, true)).toBe("Corridas e entregas");
    expect(driverModalityLabel(true, null)).toBe(
      "Corridas · entregas: desconhecido",
    );
    expect(driverModalityLabel(null, true)).toBe(
      "Entregas · corridas: desconhecido",
    );
    expect(driverModalityLabel(false, null)).toBe("Desconhecida");
  });

  it("ack de outro perfil ou presença duplicada aborta, sem sobrepor alvo", () => {
    expect(() =>
      normalizeAdminDriverDetail("driver-1", row({ profile_id: "outro" }), []),
    ).toThrow(/outro perfil/);
    expect(() =>
      normalizeAdminDriverDetail("driver-1", row(), [
        presence({ profile_id: "outro" }),
      ]),
    ).toThrow(/outro perfil/);
    expect(() =>
      normalizeAdminDriverDetail("driver-1", row(), [presence(), presence()]),
    ).toThrow(/duplicada/);
  });

  it("abas do detalhe não reintroduzem zero/offline inventados", () => {
    for (const file of ["DriverDataTab.tsx", "AnalyticsTab.tsx", "ActivityTab.tsx"]) {
      const source = readFileSync(
        resolve(
          process.cwd(),
          "src/modules/admin/components/user-detail",
          file,
        ),
        "utf8",
      );
      expect(source).not.toMatch(/total_rides(_completed|_cancelled)? \?\? 0/);
      expect(source).not.toContain("acceptance_rate ?? 0");
      expect(source).not.toContain("is_online || false");
      expect(source).not.toContain("Boolean(driverData.is_online)");
    }
    const service = readFileSync(
      resolve(
        process.cwd(),
        "src/core/admin/services/AdminDriverDetailReadService.ts",
      ),
      "utf8",
    );
    expect(service).not.toContain("emptyPresence");
    expect(service).toContain("normalizeAdminDriverDetail(profileId, data, presenceRows)");
  });
});
