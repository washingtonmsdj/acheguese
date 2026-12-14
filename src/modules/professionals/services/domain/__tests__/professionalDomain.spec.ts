/**
 * #50 T1 — domínio do módulo professionals (Serviços, /servicos).
 * Categorias e view models são puros: spec sem mock nenhum.
 */
import { describe, expect, it } from "vitest";
import { Wrench } from "lucide-react";

import type { Professional } from "@/core/professional/types";
import {
  SERVICE_CATEGORY_OPTIONS,
  SERVICE_FORM_CATEGORY_OPTIONS,
  getServiceCategoryIcon,
  getServiceCategoryLabel,
} from "../professionalCategories";
import {
  mapProfessionalToDetailView,
  mapProfessionalToItem,
} from "../professionalViewModels";

const baseProfessional: Professional = {
  professional_data_id: "pd-1",
  id: "prof-1",
  profile_id: "profile-1",
  slug: "joao-eletricista",
  name: "João Eletricista",
  description: "Instalações e manutenção",
  category: "eletricista",
  subcategory: "Quadro de distribuição",
  phone: "71999990000",
  whatsapp: "71988880000",
  email: "joao@example.com",
  geographic_path: "/br/ba/salvador/pituba",
  address: "Rua A, 1",
  neighborhood: "Pituba",
  city: "Salvador",
  state: "BA",
  latitude: -12.99,
  longitude: -38.45,
  certifications: ["NR-10"],
  experience_years: 8,
  education: "Técnico",
  price_range: "R$ 100–300",
  available_hours: { schedule: "Seg–Sex 8h–18h" },
  logo_url: "https://example.com/logo.png",
  banner_url: "https://example.com/banner.png",
  portfolio_images: ["https://example.com/1.png"],
  instagram: "@joao",
  facebook: "joao",
  linkedin: "joao",
  website: "https://example.com",
  status: "active",
  is_verified: true,
  is_accepting_clients: true,
  rating: 4.8,
  total_reviews: 42,
  total_jobs: 120,
  response_time: "1h",
  languages: ["pt-BR"],
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-02T00:00:00Z",
};

describe("professionalCategories", () => {
  it("filtro começa em 'todos' e ids são únicos", () => {
    expect(SERVICE_CATEGORY_OPTIONS[0].id).toBe("todos");
    const ids = SERVICE_CATEGORY_OPTIONS.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("opções de formulário excluem 'todos' e cobrem as categorias do core", () => {
    expect(
      SERVICE_FORM_CATEGORY_OPTIONS.some((c) => c.id === "todos"),
    ).toBe(false);
    expect(SERVICE_FORM_CATEGORY_OPTIONS).toHaveLength(
      SERVICE_CATEGORY_OPTIONS.length - 1,
    );
    // Toda categoria ofertável tem label não-vazio (contrato com o form).
    for (const option of SERVICE_FORM_CATEGORY_OPTIONS) {
      expect(option.name.trim()).not.toBe("");
      expect(getServiceCategoryLabel(option.id)).toBe(option.name);
    }
  });

  it("label/ícone de categoria desconhecida caem no fallback, sem quebrar", () => {
    expect(getServiceCategoryLabel("categoria-inventada")).toBe(
      "categoria-inventada",
    );
    expect(getServiceCategoryLabel(null)).toBe("");
    expect(getServiceCategoryLabel(undefined)).toBe("");
    expect(getServiceCategoryIcon("categoria-inventada")).toBe(Wrench);
    expect(getServiceCategoryIcon(null)).toBe(Wrench);
    expect(getServiceCategoryIcon("eletricista")).not.toBe(Wrench);
  });
});

describe("mapProfessionalToItem", () => {
  it("mapeia o profissional completo para o card da listagem", () => {
    expect(mapProfessionalToItem(baseProfessional)).toEqual({
      id: "prof-1",
      profile_id: "profile-1",
      slug: "joao-eletricista",
      name: "João Eletricista",
      category: "eletricista",
      service: "Quadro de distribuição",
      description: "Instalações e manutenção",
      rating: 4.8,
      reviews_count: 42,
      avatar_url: "https://example.com/logo.png",
      city: "Salvador",
      state: "BA",
      neighborhood: "Pituba",
      geographic_path: "/br/ba/salvador/pituba",
      price_range: "R$ 100–300",
      whatsapp: "71988880000",
      latitude: -12.99,
      longitude: -38.45,
      is_verified: true,
      response_time: "1h",
      created_at: "2026-01-01T00:00:00Z",
    });
  });

  it("campos opcionais ausentes viram vazio/null, nunca undefined", () => {
    const item = mapProfessionalToItem({
      ...baseProfessional,
      slug: undefined,
      subcategory: undefined,
      whatsapp: undefined,
      logo_url: undefined,
      city: undefined,
      state: undefined,
      neighborhood: undefined,
      geographic_path: undefined,
      price_range: undefined,
      latitude: undefined,
      longitude: undefined,
      response_time: undefined,
    });
    expect(item.slug).toBeNull();
    expect(item.service).toBe("eletricista"); // fallback p/ categoria
    expect(item.whatsapp).toBeNull();
    expect(item.avatar_url).toBeNull();
    expect(item.city).toBe("");
    expect(item.geographic_path).toBeNull();
    expect(item.latitude).toBeNull();
    expect(Object.values(item)).not.toContain(undefined);
  });
});

describe("mapProfessionalToDetailView", () => {
  it("mapeia detalhe com labels de cobertura recebidos", () => {
    const detail = mapProfessionalToDetailView(baseProfessional, [
      "Pituba",
      "Itaigara",
    ]);
    expect(detail.professional_data_id).toBe("pd-1");
    expect(detail.total_avaliacoes).toBe(42);
    expect(detail.price_medio).toBe("R$ 100–300");
    expect(detail.neighborhoods_atendidos).toEqual(["Pituba", "Itaigara"]);
    expect(detail.schedule_atendimento).toBe("Seg–Sex 8h–18h");
    expect(detail.certifications).toEqual(["NR-10"]);
  });

  it("horário sem schedule textual serializa; sem horário fica vazio", () => {
    expect(
      mapProfessionalToDetailView({
        ...baseProfessional,
        available_hours: { seg: "8-18" },
      }).schedule_atendimento,
    ).toBe(JSON.stringify({ seg: "8-18" }));
    expect(
      mapProfessionalToDetailView({
        ...baseProfessional,
        available_hours: undefined,
      }).schedule_atendimento,
    ).toBe("");
  });

  it("opcionais ausentes não vazam undefined para a página", () => {
    const detail = mapProfessionalToDetailView({
      ...baseProfessional,
      slug: undefined,
      logo_url: undefined,
      whatsapp: undefined,
      phone: undefined,
      email: undefined,
      certifications: undefined as unknown as string[],
      portfolio_images: undefined as unknown as string[],
      languages: undefined as unknown as string[],
    });
    expect(detail.slug).toBe("");
    expect(detail.photo).toBe("");
    expect(detail.certifications).toEqual([]);
    expect(detail.portfolio_images).toEqual([]);
    expect(detail.neighborhoods_atendidos).toEqual([]);
    expect(Object.values(detail)).not.toContain(undefined);
  });
});
