/**
 * Onda 281 — ponte Gastronomia x empresa (atributos/endereco/horario).
 *
 * Defeitos fechados:
 * - horario do portal vinha da sombra JSON e o calculo de aberto-agora
 *   esperava outro formato (`{schedules}` ingles): card/detalhe sempre
 *   "horario nao informado/fechado" mesmo com horario gravado;
 * - filtro aberto-agora nao era aplicado na lista (so no catalogo);
 * - erro de leitura virava lista vazia ("nenhum restaurante");
 * - sidebar do detalhe descartava endereco da rua, horario por dia e
 *   atributos da empresa (facilidades/especialidades/pagamento/modos).
 */
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const BIZ_OPEN = "11111111-1111-4111-8111-111111111111";
const BIZ_CLOSED = "22222222-2222-4222-8222-222222222222";

const db = vi.hoisted(() => ({
  errorTables: new Set<string>(),
  tables: {} as Record<string, Array<Record<string, unknown>>>,
}));

vi.mock("@/integrations/supabase", () => {
  class Builder {
    private filters: Array<(row: Record<string, unknown>) => boolean> = [];
    private rangeSlice: [number, number] | null = null;

    constructor(private table: string) {}

    select() {
      return this;
    }
    eq(column: string, value: unknown) {
      this.filters.push((row) => row[column] === value);
      return this;
    }
    in(column: string, values: readonly unknown[]) {
      this.filters.push((row) => values.includes(row[column]));
      return this;
    }
    or() {
      return this;
    }
    order() {
      return this;
    }
    range(from: number, to: number) {
      this.rangeSlice = [from, to];
      return this;
    }
    private result() {
      if (db.errorTables.has(this.table)) {
        return { data: null, error: { message: `falha em ${this.table}` } };
      }
      let rows = (db.tables[this.table] ?? []).filter((row) =>
        this.filters.every((filter) => filter(row)),
      );
      if (this.rangeSlice) {
        rows = rows.slice(this.rangeSlice[0], this.rangeSlice[1] + 1);
      }
      return { data: rows, error: null };
    }
    async maybeSingle() {
      const { data, error } = this.result();
      return { data: data?.[0] ?? null, error };
    }
    then<TResult1, TResult2>(
      onFulfilled?: ((value: unknown) => TResult1 | PromiseLike<TResult1>) | null,
      onRejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
    ) {
      return Promise.resolve(this.result()).then(onFulfilled, onRejected);
    }
  }
  return { supabase: { from: (table: string) => new Builder(table) } };
});

vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: { getProfilesByIds: vi.fn(async () => []) },
}));

vi.mock("@/core/business/services/BusinessService", async () => {
  const mappers = await vi.importActual<
    typeof import("@/core/business/services/business.mappers")
  >("@/core/business/services/business.mappers");
  return {
    BusinessService: {
      toBusinessReadModel: mappers.mapBusinessDataToBusiness,
      getBusinessDataIdByProfileId: vi.fn(async () => null),
    },
  };
});

import {
  getGastronomyBusinesses,
  getGastronomyBusinessesList,
} from "@/core/business/services/gastronomy.queries";
import { businessHoursRowsToSchedule } from "@/core/business/utils/openingHoursHelpers";
import { GastronomyBusinessInfoSidebar } from "../pages/GastronomyBusinessInfoSidebar";
import { BusinessListSection } from "../pages/landing/components/BusinessListSection";

function profileRow(businessId: string) {
  return {
    id: `profile-${businessId}`,
    business_id: businessId,
    cuisine_type: "brasileira",
    cuisine_subtypes: [],
    price_range: "$$",
    delivery_enabled: true,
    takeout_enabled: true,
    dine_in_enabled: true,
    accepts_reservations: false,
    has_parking: true,
    has_wifi: false,
    has_accessibility: false,
    has_kids_area: false,
    has_live_music: false,
    status: "active",
    metadata: {},
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  };
}

function businessRow(id: string, name: string) {
  return {
    id,
    profile_id: `owner-${id}`,
    business_name: name,
    description: "Descricao",
    category: "restaurante",
    status: "active",
    business_role: "standalone",
    slug: name.toLowerCase().replace(/\s/g, "-"),
    location_id: "loc-1",
    address_id: "addr-1",
    business_address: "Rua das Flores, 10",
    business_city: "Salvador",
    business_state: "BA",
    business_zip: "40000-000",
    facilities: ["Estacionamento", "Pet friendly"],
    specialties: ["Moqueca"],
    payment_methods: ["Pix", "Cartao de credito"],
    metadata: { modos_atendimento: ["presencial", "delivery"] },
    // Sombra JSON divergente da tabela: nao pode atravessar.
    opening_hours: { quarta: { open: "00:00", close: "00:00", closed: true } },
    business_hours: { quarta: { open: "00:00", close: "00:00", closed: true } },
    rating: 4.5,
    total_reviews: 10,
    is_premium: false,
    is_verified: true,
    address: {
      street: "Rua das Flores",
      number: "10",
      complement: "Loja 2",
      postal_code: "40000-000",
      latitude: -12.97,
      longitude: -38.5,
    },
    location: {
      name: "Pituba",
      full_name: "Pituba, Salvador - BA",
      geographic_path: "/br/ba/salvador/pituba",
    },
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  };
}

describe("onda281 ponte gastronomia", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
    db.errorTables.clear();
    db.tables = {
      gastronomy_profiles: [profileRow(BIZ_OPEN), profileRow(BIZ_CLOSED)],
      business_data: [
        businessRow(BIZ_OPEN, "Aberto Agora"),
        businessRow(BIZ_CLOSED, "Fechado Agora"),
      ],
      business_hours: [
        // Quarta-feira (3): aberto 08-22 / abre so 18h.
        { business_id: BIZ_OPEN, day_of_week: 3, opens_at: "08:00:00", closes_at: "22:00:00", is_closed: false },
        { business_id: BIZ_OPEN, day_of_week: 0, opens_at: "00:00:00", closes_at: "00:00:00", is_closed: true },
        { business_id: BIZ_CLOSED, day_of_week: 3, opens_at: "18:00:00", closes_at: "23:00:00", is_closed: false },
      ],
    };
    vi.useFakeTimers();
    // Quarta-feira, meio-dia.
    vi.setSystemTime(new Date(2026, 11, 16, 12, 0, 0));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("converte linhas de business_hours ao contrato canonico", () => {
    expect(
      businessHoursRowsToSchedule([
        { day_of_week: 1, opens_at: "09:00:00", closes_at: "18:30:00", is_closed: false },
        { day_of_week: 2, opens_at: "00:00:00", closes_at: "00:00:00", is_closed: true },
        { day_of_week: 9, opens_at: "09:00:00", closes_at: "18:00:00", is_closed: false },
      ]),
    ).toEqual({
      segunda: { open: "09:00", close: "18:30", closed: false },
      terca: { open: "00:00", close: "00:00", closed: true },
    });
    expect(businessHoursRowsToSchedule([])).toBeUndefined();
  });

  it("lista traz horario da tabela (nao da sombra) e atributos/endereco da empresa", async () => {
    const businesses = await getGastronomyBusinesses({});
    const open = businesses.find((b) => b.business_data_id === BIZ_OPEN);
    expect(open?.horario_funcionamento).toEqual({
      quarta: { open: "08:00", close: "22:00", closed: false },
      domingo: { open: "00:00", close: "00:00", closed: true },
    });
    expect(open?.facilidades).toContain("Pet friendly");
    expect(open?.especialidades).toContain("Moqueca");
    expect(open?.formas_pagamento).toContain("Pix");
    expect(open?.modos_atendimento).toEqual(["presencial", "delivery"]);
    expect(open?.address?.street).toBe("Rua das Flores");
    expect(open?.business_zip).toBe("40000-000");
  });

  it("aberto-agora filtra lista e catalogo pela mesma regra", async () => {
    const filtered = await getGastronomyBusinesses({ is_open_now: true });
    expect(filtered.map((b) => b.business_data_id)).toEqual([BIZ_OPEN]);

    const page = await getGastronomyBusinessesList({
      pageParam: 0,
      pageSize: 12,
      filters: { is_open_now: true },
    });
    expect(page.businesses.map((b) => b.business_data_id)).toEqual([BIZ_OPEN]);
    expect(page.totalCount).toBe(1);
    expect(page.nextPage).toBeNull();
  });

  it("erro de leitura lanca em vez de virar lista vazia", async () => {
    db.errorTables.add("business_hours");
    await expect(getGastronomyBusinesses({})).rejects.toThrow(
      "falha em business_hours",
    );

    db.errorTables.clear();
    db.errorTables.add("gastronomy_profiles");
    await expect(
      getGastronomyBusinessesList({ pageParam: 0, pageSize: 12, filters: {} }),
    ).rejects.toThrow("falha em gastronomy_profiles");
  });

  it("sidebar nao descarta endereco, horario por dia nem atributos da empresa", () => {
    render(
      <GastronomyBusinessInfoSidebar
        business={{
          business_city: "Salvador",
          business_state: "BA",
          business_zip: "40000-000",
          horario_funcionamento: {
            segunda: { open: "08:00", close: "22:00", closed: false },
            domingo: { open: "00:00", close: "00:00", closed: true },
          },
          facilidades: ["Estacionamento", "Pet friendly"],
          especialidades: ["Moqueca"],
          formas_pagamento: ["Pix"],
          modos_atendimento: ["delivery"],
          address: {
            street: "Rua das Flores",
            number: "10",
            complement: "Loja 2",
            postal_code: "40000-000",
            latitude: null,
            longitude: null,
          },
          location: { name: "Pituba", full_name: "Pituba, Salvador - BA" },
          gastronomy_profile: {
            accepts_reservations: true,
            has_parking: true,
            has_wifi: false,
            has_accessibility: false,
            has_kids_area: false,
            has_live_music: false,
          },
        }}
        openingStatus={{ isOpen: true, statusText: "Aberto agora", dotColor: "green" }}
        onNavigate={() => undefined}
      />,
    );

    // Endereco mesmo sem coordenadas; sem botao de rota fingido.
    expect(screen.getByText("Rua das Flores, 10, Loja 2")).toBeTruthy();
    expect(screen.getByText("CEP 40000-000")).toBeTruthy();
    expect(screen.queryByText("Como chegar")).toBeNull();
    // Horario por dia.
    expect(screen.getByText("Segunda-feira")).toBeTruthy();
    expect(screen.getByText("08:00 - 22:00")).toBeTruthy();
    expect(screen.getByText("Fechado")).toBeTruthy();
    // Atributos da empresa + perfil, sem duplicar Estacionamento.
    expect(screen.getAllByText("Estacionamento")).toHaveLength(1);
    expect(screen.getByText("Pet friendly")).toBeTruthy();
    expect(screen.getByText("Moqueca")).toBeTruthy();
    expect(screen.getByText("Aceita reservas")).toBeTruthy();
    expect(screen.getByText("Delivery")).toBeTruthy();
    expect(screen.getByText("Pix")).toBeTruthy();
    // Sem contato declarado, sem card de contato vazio.
    expect(screen.queryByText("Contato")).toBeNull();
  });

  it("lista distingue erro de vazio e oferece retry", () => {
    const onRetry = vi.fn();
    const baseProps = {
      businesses: [],
      displayLayout: "grid" as const,
      distanceMap: new Map<string, number>(),
      totalCount: 0,
      subtitle: "",
      isLoading: false,
      canLoadMore: false,
      isFetchingMore: false,
      hasActiveFilters: false,
      searchQuery: "",
      onLoadMore: () => undefined,
      onClearFilters: () => undefined,
      onRemoveSearchQuery: () => undefined,
      onRemoveCuisineFilter: () => undefined,
    };

    const { rerender } = render(
      <BusinessListSection {...baseProps} isError onRetry={onRetry} />,
    );
    expect(
      screen.getByText("Não foi possível carregar os restaurantes"),
    ).toBeTruthy();
    expect(screen.queryByText("Nenhum restaurante encontrado")).toBeNull();
    fireEvent.click(screen.getByText("Tentar novamente"));
    expect(onRetry).toHaveBeenCalledTimes(1);

    rerender(<BusinessListSection {...baseProps} />);
    expect(screen.getByText("Nenhum restaurante encontrado")).toBeTruthy();
  });
});
