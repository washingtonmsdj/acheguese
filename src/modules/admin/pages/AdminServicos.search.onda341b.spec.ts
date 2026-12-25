import { describe, expect, it } from "vitest";
import {
  availabilityLabel,
  matchesAdminProfessionalSearch,
  type AdminProfessionalSearchFields,
} from "./AdminServicos.search";

const professional = (
  over: Partial<AdminProfessionalSearchFields>,
): AdminProfessionalSearchFields => ({
  name: "Sebastião Conceição",
  category: "eletricista",
  neighborhood: "São Cristóvão",
  status: "active",
  is_verified: true,
  ...over,
});

const pros = [
  professional({}),
  professional({
    name: "Maria Clara",
    category: "tecnico_celular",
    neighborhood: null,
    status: "inactive",
    is_verified: false,
  }),
];

const names = (search: string) =>
  pros
    .filter((pro) => matchesAdminProfessionalSearch(pro, search))
    .map((pro) => pro.name);

describe("matchesAdminProfessionalSearch (onda 341B)", () => {
  it("acha sem acento e multi-termo fora de ordem entre campos", () => {
    expect(names("sebastiao conceicao")).toEqual(["Sebastião Conceição"]);
    expect(names("conceicao sebastiao")).toEqual(["Sebastião Conceição"]);
    expect(names("eletricista sao cristovao")).toEqual([
      "Sebastião Conceição",
    ]);
    expect(names("cristovao sebastiao")).toEqual(["Sebastião Conceição"]);
  });

  it("acha com acento na consulta e categoria com sublinhado por extenso", () => {
    expect(names("Sebastião")).toEqual(["Sebastião Conceição"]);
    expect(names("tecnico celular")).toEqual(["Maria Clara"]);
    expect(names("técnico de celular")).toEqual([]);
  });

  it("rótulos exibidos são pesquisáveis (disponibilidade e verificado)", () => {
    expect(availabilityLabel("active")).toBe("Ativo");
    expect(availabilityLabel("inactive")).toBe("Pausado");
    expect(availabilityLabel("suspended")).toBe("Suspenso");
    expect(availabilityLabel("pending")).toBe("Pendente");
    expect(names("ativo verificado")).toEqual(["Sebastião Conceição"]);
    expect(names("pausado maria")).toEqual(["Maria Clara"]);
  });

  it("termo impesquisável não casa nada, nunca lista tudo", () => {
    expect(names("%%%")).toEqual([]);
    expect(names("___")).toEqual([]);
    expect(names("sebastiao inexistente")).toEqual([]);
  });

  it("consulta vazia não filtra e campos nulos não quebram", () => {
    expect(names("")).toEqual(["Sebastião Conceição", "Maria Clara"]);
    expect(names("   ")).toEqual(["Sebastião Conceição", "Maria Clara"]);
    expect(names("clara")).toEqual(["Maria Clara"]);
  });
});
