import { describe, expect, it } from "vitest";
import { getMobilityServiceContext } from "./mobilityNavigation";

describe("getMobilityServiceContext", () => {
  it.each([
    ["/central/motorista", "motorista", "home"],
    ["/central/motorista/corridas", "motorista", "corridas"],
    ["/central/motorista/corridas/123", "motorista", "corridas"],
    ["/central/motoboy", "motoboy", "home"],
    ["/central/motoboy/entregas", "motoboy", "entregas"],
    ["/central/motoboy/entregas/123", "motoboy", "entregas"],
    ["/mobilidade", "hub", "home"],
  ] as const)("resolve %s to its most specific section", (pathname, service, section) => {
    expect(getMobilityServiceContext(pathname)).toEqual({ service, section });
  });
});
