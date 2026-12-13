import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { OSRMProvider } from "./OSRMProvider";

const fetchMock = vi.fn();

const routePayload = {
  code: "Ok",
  routes: [
    {
      distance: 1500,
      duration: 300,
      geometry: {
        coordinates: [
          [-38.5, -12.9],
          [-38.4, -12.8],
        ] as [number, number][],
      },
      legs: [
        {
          distance: 1500,
          duration: 300,
          steps: [
            {
              distance: 1500,
              duration: 300,
              name: "Rua Teste",
              maneuver: { type: "depart" },
              geometry: {
                coordinates: [
                  [-38.5, -12.9],
                  [-38.4, -12.8],
                ] as [number, number][],
              },
            },
          ],
        },
      ],
    },
  ],
};

const jsonResponse = (body: unknown, init?: ResponseInit) =>
  new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
    ...init,
  });

describe("OSRMProvider bounded fetch", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("calculates a route through the bounded fetch (no credentials, no redirects)", async () => {
    fetchMock.mockResolvedValue(jsonResponse(routePayload));

    const provider = new OSRMProvider();
    const result = await provider.calculateRoute({
      origin: { latitude: -12.9, longitude: -38.5 },
      destination: { latitude: -12.8, longitude: -38.4 },
      options: { profile: "car" },
    });

    expect(result.primaryRoute.distanceMeters).toBe(1500);
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({
      credentials: "omit",
      redirect: "error",
      headers: { "User-Agent": "VizinhancaApp/1.0" },
    });
  });

  it("surfaces an HTTP error status instead of parsing the body", async () => {
    fetchMock.mockResolvedValue(new Response("erro", { status: 500 }));

    const provider = new OSRMProvider();
    await expect(
      provider.calculateETA({
        origin: { latitude: -12.9, longitude: -38.5 },
        destination: { latitude: -12.8, longitude: -38.4 },
        profile: "car",
      }),
    ).rejects.toThrow("HTTP 500");
  });

  it("refuses an oversized route body instead of loading it into memory", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(routePayload, {
        headers: {
          "content-type": "application/json",
          "content-length": String(11 * 1024 * 1024),
        },
      }),
    );

    const provider = new OSRMProvider();
    await expect(
      provider.calculateRoute({
        origin: { latitude: -12.9, longitude: -38.5 },
        destination: { latitude: -12.8, longitude: -38.4 },
        options: { profile: "car" },
      }),
    ).rejects.toThrow(/excede 10485760 bytes/);
  });

  it("validate() returns false when the bounded fetch fails", async () => {
    fetchMock.mockResolvedValue(new Response("erro", { status: 503 }));

    const provider = new OSRMProvider();
    await expect(provider.validate()).resolves.toBe(false);
  });
});
