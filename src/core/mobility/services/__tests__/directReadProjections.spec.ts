import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

function readProjectFile(path: string): string {
  return readFileSync(resolve(process.cwd(), path), "utf8");
}

const boarding = readProjectFile(
  "src/core/mobility/services/BoardingPointService.ts",
);
const activity = readProjectFile(
  "src/core/mobility/services/DriverActivityStatsService.ts",
);

function countOccurrences(source: string, needle: string): number {
  return source.split(needle).length - 1;
}

describe("entregas: projecoes das leituras diretas fora do mobility.queries (mobilidade-entregas-18)", () => {
  it("BoardingPointService le ride_requests por uma unica fronteira", () => {
    expect(countOccurrences(boarding, '.from("ride_requests")')).toBe(1);
    expect(boarding).not.toContain('select("*")');
    expect(boarding).not.toContain("select('*')");
  });

  it("BoardingPointService nao baixa geographic_path (coluna sem nenhum leitor)", () => {
    expect(boarding).not.toContain("geographic_path");
  });

  it("o join de locations do BoardingPointService traz so os campos consumidos", () => {
    // Consumidos na agregacao: id (fallback do locationId), name (nome e
    // classificacao), full_name (endereco exibido) e type (classificacao).
    const joinStart = boarding.indexOf("pickup_location:locations!");
    const joinEnd = boarding.indexOf(")", joinStart);
    const join = boarding.slice(joinStart, joinEnd);
    expect(join).toContain("id");
    expect(join).toContain("name");
    expect(join).toContain("full_name");
    expect(join).toContain("type");
    expect(join).not.toContain("geographic_path");
  });

  it("BoardingPointService filtra e limita a amostra no servidor", () => {
    expect(boarding).toContain('.not("pickup_location_id", "is", null)');
    expect(boarding).toContain("RECENT_BOARDING_POINT_SAMPLE_LIMIT");
  });

  it("DriverActivityStatsService le ride_requests por uma unica fronteira", () => {
    expect(countOccurrences(activity, '.from("ride_requests")')).toBe(1);
    expect(activity).not.toContain('select("*")');
    expect(activity).not.toContain("select('*')");
  });

  it("a projecao do DriverActivityStatsService e exatamente started_at, completed_at", () => {
    expect(activity).toContain('.select("started_at, completed_at")');
  });

  it("os dois campos da projecao alimentam todos os calculos de duracao", () => {
    expect(activity).toContain(
      "minutesBetween(ride.started_at, ride.completed_at)",
    );
    expect(activity).toContain("new Date(ride.completed_at) < since");
  });

  it("DriverActivityStatsService recorta a amostra no servidor (motorista + sessao completa)", () => {
    expect(activity).toContain('.eq("driver_profile_id", driverProfileId)');
    expect(activity).toContain('.not("started_at", "is", null)');
    expect(activity).toContain('.not("completed_at", "is", null)');
    expect(activity).toContain("DRIVER_ACTIVITY_SESSION_LIMIT");
  });
});
