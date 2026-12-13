import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { IBGEService } from "./IBGEService";

const fetchMock = vi.fn();

const jsonResponse = (body: unknown, init?: ResponseInit) =>
  new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
    ...init,
  });

describe("IBGEService bounded fetch", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
    IBGEService.clearCache();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("loads estados through the bounded fetch (no credentials, no redirects)", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse([
        {
          id: 29,
          sigla: "BA",
          nome: "Bahia",
          regiao: { id: 2, sigla: "NE", nome: "Nordeste" },
        },
      ]),
    );

    const estados = await IBGEService.getEstados();
    expect(estados).toHaveLength(1);
    expect(estados[0]?.sigla).toBe("BA");
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({
      credentials: "omit",
      redirect: "error",
    });
  });

  it("falls back to the basic list when the provider answers an error status", async () => {
    fetchMock.mockResolvedValue(new Response("erro", { status: 502 }));

    const estados = await IBGEService.getEstados();
    expect(estados).toHaveLength(27);
  });

  it("refuses an oversized body instead of loading it into memory (municipios falls back to [])", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse([], {
        headers: {
          "content-type": "application/json",
          "content-length": String(2 * 1024 * 1024),
        },
      }),
    );

    await expect(IBGEService.getMunicipiosPorEstado("BA")).resolves.toEqual([]);
  });

  it("does not call the provider with an invalid UF or municipio id (URL interpolation guard)", async () => {
    await expect(
      IBGEService.getMunicipiosPorEstado("../../admin"),
    ).resolves.toEqual([]);
    await expect(IBGEService.getDistritosPorMunicipio(-1)).resolves.toEqual([]);
    await expect(IBGEService.getDistritosPorMunicipio(1.5)).resolves.toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
