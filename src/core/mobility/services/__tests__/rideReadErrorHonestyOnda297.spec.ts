import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

// Onda 297B: erro de leitura ≠ ausência comprovada. As três leituras de
// corrida relançam o erro (como getMobilityConversations já fazia); null/0
// só quando a query conclui sem linha.
const fakeState = vi.hoisted(() => ({
  result: { data: null, error: null } as {
    data: unknown;
    error: { message: string; code?: string } | null;
  },
}));

vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: () => {
      const chain = {
        select: () => chain,
        eq: () => chain,
        maybeSingle: async () => fakeState.result,
      };
      return chain;
    },
  },
}));

import {
  getRideAvailableSeats,
  getRideBasicInfo,
  getRideWithAddresses,
} from "../mobility.ride-read-queries";

const dbError = { message: "connection reset", code: "08006" };

beforeEach(() => {
  fakeState.result = { data: null, error: null };
});

describe("getRideWithAddresses — erro propaga, ausência é null", () => {
  it("relança o erro do banco em vez de afirmar corrida inexistente", async () => {
    fakeState.result = { data: null, error: dbError };
    await expect(getRideWithAddresses("ride-1")).rejects.toBe(dbError);
  });

  it("retorna null só com ausência comprovada (sem erro, sem linha)", async () => {
    await expect(getRideWithAddresses("ride-1")).resolves.toBeNull();
  });

  it("retorna a linha quando ela existe", async () => {
    fakeState.result = {
      data: { id: "ride-1", suggested_price: 25 },
      error: null,
    };
    await expect(getRideWithAddresses("ride-1")).resolves.toMatchObject({
      id: "ride-1",
      suggested_price: 25,
    });
  });
});

describe("getRideBasicInfo — erro propaga, ausência é null", () => {
  it("relança o erro do banco", async () => {
    fakeState.result = { data: null, error: dbError };
    await expect(getRideBasicInfo("ride-1")).rejects.toBe(dbError);
  });

  it("retorna null só com ausência comprovada", async () => {
    await expect(getRideBasicInfo("ride-1")).resolves.toBeNull();
  });
});

describe("getRideAvailableSeats — erro propaga, ausência é null (277+297B)", () => {
  it("relança o erro do banco em vez de afirmar zero vagas", async () => {
    fakeState.result = { data: null, error: dbError };
    await expect(getRideAvailableSeats("ride-1")).rejects.toBe(dbError);
  });

  it("retorna null só com ausência comprovada", async () => {
    await expect(getRideAvailableSeats("ride-1")).resolves.toBeNull();
  });

  it("retorna as vagas da linha existente", async () => {
    fakeState.result = { data: { available_seats: 3 }, error: null };
    await expect(getRideAvailableSeats("ride-1")).resolves.toBe(3);
  });
});

describe("BuscandoMotoristaPage consome o erro (não busca para sempre)", () => {
  const here = dirname(fileURLToPath(import.meta.url));
  const page = readFileSync(
    join(here, "../../../../modules/mobility/pages/BuscandoMotoristaPage.tsx"),
    "utf8",
  );

  it("lê isError/refetch da query e expõe alerta com retry", () => {
    expect(page).toContain("isError: rideLoadError");
    expect(page).toContain('role="alert"');
    expect(page).toContain("refetchRide()");
    expect(page).toContain("LOAD_ERROR_TITLE");
  });

  it("distingue corrida não encontrada do erro de carga", () => {
    expect(page).toContain("rideNotFound");
    expect(page).toContain("NOT_FOUND_TITLE");
  });
});
