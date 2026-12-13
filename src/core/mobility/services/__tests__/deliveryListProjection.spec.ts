import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

function readProjectFile(path: string): string {
  return readFileSync(resolve(process.cwd(), path), "utf8");
}

const hook = readProjectFile("src/modules/mobility/hooks/useDelivery.ts");
const queries = readProjectFile(
  "src/core/mobility/services/mobility.queries.ts",
);

function functionBody(source: string, name: string, nextName: string): string {
  const start = source.indexOf(name);
  const end = source.indexOf(nextName, start);
  return source.slice(start, end);
}

describe("entregas: projecao minima da lista (mobilidade-entregas-12)", () => {
  it("useDelivery nao baixa todas as corridas do usuario", () => {
    expect(hook).not.toContain("getUserRides");
    expect(hook).toContain(
      "getUserDeliveries(user.id, sourceType, sourceId)",
    );
  });

  it("o filtro fail-closed de origem segue como defesa no hook", () => {
    expect(hook).toContain("isDeliveryRideOfSource(r, sourceType, sourceId)");
  });

  it("getUserDeliveries recorta modo e origem no servidor", () => {
    const body = functionBody(
      queries,
      "export async function getUserDeliveries(",
      "export async function getUserRides(",
    );
    expect(body).toContain('.eq("ride_mode", RIDE_MODE.MOTOBOY)');
    expect(body).toContain('.eq("source_type", sourceType)');
    expect(body).toContain('.eq("source_id", sourceId)');
    expect(body).toContain(".select(RIDE_REQUEST_READ_SELECT)");
    expect(body).toContain("toRideRequestReadModel");
    expect(body).not.toContain('select("*")');
  });

  it("getUserRides segue existindo para o historico do passageiro", () => {
    expect(queries).toContain("export async function getUserRides(");
  });
});
