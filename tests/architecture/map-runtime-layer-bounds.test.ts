import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

function readProjectFile(path: string): string {
  return readFileSync(resolve(process.cwd(), path), "utf8");
}

describe("map runtime bounded reads", () => {
  // MapGastronomy/MapServices/MapClassifiedsLayerRuntimeService eram
  // órfãos (zero importador) e foram aposentados na onda 285B lote 6;
  // a leitura classificada viva segue travada abaixo.
  const classifiedsQuery = readProjectFile(
    "src/core/classifieds/services/classifieds.map-queries.ts",
  );

  it("keeps classified spatial filtering inside the Classifieds owner", () => {
    expect(classifiedsQuery).toContain('.gte("longitude", west)');
    expect(classifiedsQuery).toContain('.lte("longitude", east)');
    expect(classifiedsQuery).toContain('.gte("latitude", south)');
    expect(classifiedsQuery).toContain('.lte("latitude", north)');
    expect(classifiedsQuery).toContain('.limit(limit)');
    expect(classifiedsQuery).toContain("resolveLocationDescendants(territoryFilter)");
    expect(classifiedsQuery).toContain("reach.eq.city");
  });
});
