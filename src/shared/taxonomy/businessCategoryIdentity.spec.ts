import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { BUSINESS_CATEGORY_OPTIONS } from "@/shared/taxonomy/businessCategories";
import { getBusinessCategorySubject } from "./businessCategoryIdentity";

describe("cor de cada categoria de empresa", () => {
  const subjects = BUSINESS_CATEGORY_OPTIONS.map(({ value }) => getBusinessCategorySubject(value));

  it("dá uma cor diferente para cada categoria", () => {
    expect(new Set(subjects).size).toBe(subjects.length);
  });

  it("só usa assuntos que existem na identidade", () => {
    const css = readFileSync("src/core/community-feed/styles/communityIdentity.css", "utf8");
    // "pergunta" é o azul padrão, sem seletor próprio.
    for (const subject of subjects.filter((item) => item !== "pergunta")) {
      expect(css, subject).toContain(`[data-subject="${subject}"]`);
    }
  });

  it("não quebra com categoria desconhecida ou ausente", () => {
    for (const value of ["inexistente", "", null, undefined]) {
      expect(getBusinessCategorySubject(value)).toBe(getBusinessCategorySubject("outros"));
    }
  });
});
