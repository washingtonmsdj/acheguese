import fs from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const read = (relative: string) => fs.readFileSync(path.join(ROOT, relative), "utf8");

const CREATE_VISUAL_FILES = [
  "src/modules/business/components/create/BasicInfoStep.tsx",
  "src/modules/business/components/create/ContactLocationStep.tsx",
  "src/modules/business/components/BusinessCategoryPicker.tsx",
  "src/modules/business/components/StepProgress.tsx",
] as const;

const LEGACY_VISUAL_UTILITIES = [
  "bg-primary",
  "text-primary",
  "border-primary",
  "from-primary",
  "bg-card",
  "border-border",
  "text-foreground",
  "text-muted-foreground",
  "bg-background",
  "via-background",
  "to-background",
  "border-input",
  "bg-muted",
  "ring-ring",
] as const;

describe("Business create visual SSOT", () => {
  it("keeps the active create flow free of generic theme primitives", () => {
    for (const relative of CREATE_VISUAL_FILES) {
      const source = read(relative);
      for (const legacy of LEGACY_VISUAL_UTILITIES) {
        expect(source, `${relative} must not reintroduce ${legacy}`).not.toContain(legacy);
      }
    }
  });

  it("projects the create flow from the shared business workspace sheet", () => {
    const page = read("src/modules/business/pages/CriarEmpresaPage.tsx");
    const sheet = read("src/modules/business/styles/businessWorkspace.css");
    const progress = read("src/modules/business/components/StepProgress.css");

    expect(page).toContain("biz-scope");
    expect(page).toContain("getBusinessCategorySubject");
    for (const token of ["--territory-canvas", "--territory-ink", "--territory-brand", "--territory-border"]) {
      expect(sheet).toContain(`var(${token})`);
    }
    expect(progress).toContain("var(--territory-brand)");
  });
});
