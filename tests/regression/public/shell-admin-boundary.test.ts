import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("public shell admin boundary", () => {
  it("keeps the page header free from admin site settings calls", () => {
    const source = readFileSync(
      resolve("src/app/components/navigation/AppPageHeader.tsx"),
      "utf8",
    );

    expect(source).not.toContain("useSiteSettings");
    expect(source).not.toContain("@/core/admin");
    expect(source).not.toContain("admin-site-settings-rpc");
  });
});
