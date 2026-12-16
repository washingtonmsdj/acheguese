import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const businessDetail = readFileSync(
  "src/modules/business/company/pages/TerritoryBusinessDetail.tsx",
  "utf8",
);

describe("TerritoryBusinessDetail contact URL safety", () => {
  it("delegates external contact URLs to the shared validated builders", () => {
    expect(businessDetail).toContain("const websiteHref = buildWebsiteUrl(institutional.website);");
    expect(businessDetail).toContain("const instagramHref = buildInstagramUrl(business.instagram);");
    expect(businessDetail).toContain("const facebookHref = buildFacebookUrl(business.facebook);");
    expect(businessDetail).toContain("const whatsappHref = buildWhatsAppUrl(whatsapp);");

    expect(businessDetail).not.toContain(
      'if (/^https?:\\/\\//i.test(value)) return value;',
    );
    expect(businessDetail).not.toContain("cleaned.includes(`${network}.com`)");
    expect(businessDetail).not.toContain(
      'return `https://${network}.com/${handle}`;',
    );
  });
});
