import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

function readProjectFile(path: string): string {
  return readFileSync(resolve(process.cwd(), path), "utf8");
}

const queries = readProjectFile(
  "src/core/mobility/services/mobility.queries.ts",
);
const historyHook = readProjectFile(
  "src/modules/mobility/hooks/useRideHistory.ts",
);
const historyUnified = readProjectFile(
  "src/modules/mobility/components/RideHistoryUnified.tsx",
);
const mobilidadeHook = readProjectFile(
  "src/modules/mobility/hooks/useMobilidade.ts",
);

function functionBody(source: string, name: string, nextName: string): string {
  const start = source.indexOf(name);
  const end = source.indexOf(nextName, start);
  return source.slice(start, end);
}

describe("entregas: historico recortado no servidor (mobilidade-entregas-17)", () => {
  it("useRideHistory nao baixa todas as corridas do usuario", () => {
    expect(historyHook).not.toContain("getUserRides");
    expect(historyHook).toContain("getUserRideHistory(user.id)");
  });

  it("RideHistoryUnified nao baixa todas as corridas do usuario", () => {
    expect(historyUnified).not.toContain("getUserRides");
    expect(historyUnified).toContain("getUserRideHistory(user.id)");
  });

  it("o filtro fail-closed de encerradas segue como defesa nos dois consumidores", () => {
    expect(historyHook).toContain("isClosedRideStatus(ride.status)");
    expect(historyUnified).toContain("isClosedRideStatus(ride.status)");
  });

  it("getUserRideHistory recorta status encerrados no servidor com a lista SSOT", () => {
    const body = functionBody(
      queries,
      "export async function getUserRideHistory(",
      "export async function getDriverDataIdByProfileId(",
    );
    expect(body).toContain('.in("status", QUERYABLE_CLOSED_RIDE_STATUSES)');
    expect(body).toContain(".select(RIDE_REQUEST_READ_SELECT)");
    expect(body).toContain(".map(toRideRequestReadModel)");
    expect(body).not.toContain('select("*")');
    expect(queries).toContain("QUERYABLE_CLOSED_RIDE_STATUSES");
  });

  it("getUserRides segue existindo para quem precisa de abertas + encerradas", () => {
    expect(queries).toContain("export async function getUserRides(");
    expect(mobilidadeHook).toContain("getUserRides(user.id)");
  });
});
