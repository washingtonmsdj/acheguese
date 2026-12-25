import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync(
  "src/app/features/business-landing/pages/TerritoryBusinessDirectory.tsx",
  "utf8",
);

describe("business directory sort boundary", () => {
  it("accepts select values only through the canonical sort option list", () => {
    expect(source).toContain("const BUSINESS_SORT_OPTIONS");
    expect(source).toContain("function isBusinessSortOption(value: string)");
    expect(source).toContain(
      "BUSINESS_SORT_OPTIONS.some((option) => option.value === value)",
    );
    expect(source).toContain("if (isBusinessSortOption(value)) onSortChange(value);");
    expect(source).not.toContain("as BusinessSortOption");
  });

  it("does not offer a distance order it cannot measure", () => {
    expect(source).not.toContain('value: "distance"');
  });
});
