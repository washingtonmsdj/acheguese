import { describe, expect, it } from "vitest";
import type { DriverRequest } from "../sections/types";
import { filterDrivers } from "./statsCalculator";

const driver = (over: Partial<DriverRequest>): DriverRequest => ({
  id: "d1",
  profile_id: "p1",
  name: "Sebastião Conceição",
  vehicle_plate: "ABC-1D23",
  vehicle_model: "Fiat Argo",
  neighborhood: "São Cristóvão",
  city: "Salvador",
  is_online: false,
  rating: 5,
  total_rides: 10,
  created_at: "2026-01-01T00:00:00.000Z",
  verification_status: "verified",
  is_suspended: false,
  ...over,
});

const drivers = [
  driver({}),
  driver({
    id: "d2",
    name: "Maria Clara",
    vehicle_plate: null,
    vehicle_model: null,
    neighborhood: null,
    city: null,
    verification_status: "pending",
  }),
];

const ids = (search: string, filter: "all" | "pending" | "approved" = "all") =>
  filterDrivers(drivers, filter, search).map((d) => d.id);

describe("filterDrivers busca (onda 340B)", () => {
  it("acha sem acento e multi-termo fora de ordem entre campos", () => {
    expect(ids("sebastiao conceicao")).toEqual(["d1"]);
    expect(ids("conceicao sebastiao")).toEqual(["d1"]);
    expect(ids("cristovao argo")).toEqual(["d1"]);
    expect(ids("salvador sebastiao")).toEqual(["d1"]);
  });

  it("acha com acento na consulta e placa com ou sem pontuação", () => {
    expect(ids("Sebastião")).toEqual(["d1"]);
    expect(ids("abc-1d23")).toEqual(["d1"]);
    expect(ids("abc1d23")).toEqual(["d1"]);
    expect(ids("sebastiao abc1d23")).toEqual(["d1"]);
  });

  it("termo impesquisável não casa nada, nunca lista tudo", () => {
    expect(ids("%%%")).toEqual([]);
    expect(ids("___")).toEqual([]);
    expect(ids("sebastiao inexistente")).toEqual([]);
  });

  it("consulta vazia não filtra e compõe com o filtro de status", () => {
    expect(ids("")).toEqual(["d1", "d2"]);
    expect(ids("   ")).toEqual(["d1", "d2"]);
    expect(ids("maria", "pending")).toEqual(["d2"]);
    expect(ids("sebastiao", "pending")).toEqual([]);
    expect(ids("sebastiao", "approved")).toEqual(["d1"]);
  });

  it("campos nulos não quebram a busca", () => {
    expect(ids("clara")).toEqual(["d2"]);
  });
});
