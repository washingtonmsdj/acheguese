import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, describe, expect, it } from "vitest";
import { validateSecurityConfig } from "../../tools/security/validate-security-config";
import {
  CACHE_HEADERS,
  SECURITY_AUDIT_LOG,
  SECURITY_HEADERS,
} from "../../src/shared/config/security.config";

// A "today" inside the audit window so fixture verdicts depend only on
// the fixture, not on the calendar.
// Vitest imports the SSOT in DEV mode, whose script-src intentionally
// carries unsafe-inline/eval; the tsx CLI gate never does.
const IN_WINDOW = {
  today: new Date(`${SECURITY_AUDIT_LOG.lastReview}T12:00:00Z`),
  isDev: true,
};
const COMPONENTS = ["SafeHtml.tsx", "SafeLink.tsx", "SafeImage.tsx"];

let roots: string[] = [];

function validVercelJson(): Record<string, unknown> {
  return {
    headers: [
      {
        source: "/(.*)",
        headers: Object.entries(SECURITY_HEADERS).map(([key, value]) => ({
          key,
          value,
        })),
      },
      ...Object.values(CACHE_HEADERS).map((cache) => ({
        source: cache.pattern,
        headers: Object.entries(cache.headers).map(([key, value]) => ({
          key,
          value,
        })),
      })),
    ],
  };
}

function makeRoot(mutate?: (vercel: Record<string, any>) => void): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "sec-config-"));
  roots.push(root);
  const vercel = validVercelJson() as Record<string, any>;
  mutate?.(vercel);
  fs.writeFileSync(path.join(root, "vercel.json"), JSON.stringify(vercel));
  const componentsDir = path.join(root, "src/shared/components/security");
  fs.mkdirSync(componentsDir, { recursive: true });
  for (const component of COMPONENTS) {
    fs.writeFileSync(
      path.join(componentsDir, component),
      "export const component = true;\n",
    );
  }
  return root;
}

afterEach(() => {
  for (const root of roots) fs.rmSync(root, { recursive: true, force: true });
  roots = [];
});

describe("validate-security-config fail-closed", () => {
  it("accepts a fixture that materializes the SSOT exactly", () => {
    const { errors } = validateSecurityConfig(makeRoot(), IN_WINDOW);
    expect(errors).toEqual([]);
  });

  it("rejects a weaker security header smuggled into another block", () => {
    const root = makeRoot((vercel) => {
      vercel.headers.push({
        source: "/admin/:path*",
        headers: [
          { key: "content-security-policy", value: "default-src *" },
          { key: "X-Frame-Options", value: "ALLOWALL" },
        ],
      });
    });
    const { errors } = validateSecurityConfig(root, IN_WINDOW);
    expect(errors.some((e) => e.includes("redeclares security header"))).toBe(
      true,
    );
  });

  it("rejects report-only CSP and drifted/missing/extra global headers", () => {
    const root = makeRoot((vercel) => {
      const global = vercel.headers[0].headers;
      global.find((h: any) => h.key === "X-Frame-Options").value = "SAMEORIGIN";
      global.splice(
        global.findIndex((h: any) => h.key === "Referrer-Policy"),
        1,
      );
      global.push({ key: "Content-Security-Policy-Report-Only", value: "x" });
      global.push({ key: "X-Custom", value: "x" });
    });
    const { errors } = validateSecurityConfig(root, IN_WINDOW);
    expect(errors.some((e) => e.includes("X-Frame-Options"))).toBe(true);
    expect(
      errors.some((e) => e.includes("missing header Referrer-Policy")),
    ).toBe(true);
    expect(errors.some((e) => e.includes("forbidden header"))).toBe(true);
    expect(errors.some((e) => e.includes("absent from security SSOT"))).toBe(
      true,
    );
  });

  it("rejects cache drift, duplicate blocks and malformed headers", () => {
    const root = makeRoot((vercel) => {
      vercel.headers[1].headers[0].value = "public, max-age=0";
      vercel.headers.push(vercel.headers[2]);
      vercel.headers.push({
        source: "/broken",
        headers: [{ key: "X-Broken" }],
      });
    });
    const { errors } = validateSecurityConfig(root, IN_WINDOW);
    expect(errors.some((e) => e.includes("cache block"))).toBe(true);
    expect(errors.some((e) => e.includes("exactly one cache block"))).toBe(
      true,
    );
    expect(errors.some((e) => e.includes("is malformed"))).toBe(true);
  });

  it("rejects missing vercel.json, missing component and local allowlists", () => {
    const root = makeRoot();
    fs.rmSync(path.join(root, "vercel.json"));
    const componentsDir = path.join(root, "src/shared/components/security");
    fs.rmSync(path.join(componentsDir, "SafeLink.tsx"));
    fs.writeFileSync(
      path.join(componentsDir, "SafeHtml.tsx"),
      'export let ALLOWED_TAGS: string[] = ["script"];\n',
    );
    const { errors } = validateSecurityConfig(root, IN_WINDOW);
    expect(errors.some((e) => e.includes("vercel.json not found"))).toBe(true);
    expect(errors.some((e) => e.includes("SafeLink.tsx"))).toBe(true);
    expect(errors.some((e) => e.includes("Hardcoded security config"))).toBe(
      true,
    );
  });

  it("rejects unsafe script-src values outside DEV", () => {
    // The DEV-materialized fixture CSP is exactly what production must
    // never ship; with isDev off the gate must name it.
    const { errors } = validateSecurityConfig(makeRoot(), {
      today: IN_WINDOW.today,
      isDev: false,
    });
    expect(errors.some((e) => e.includes("unsafe-inline"))).toBe(true);
  });

  it("rejects an overdue security audit instead of warning forever", () => {
    const afterWindow = new Date(
      new Date(`${SECURITY_AUDIT_LOG.nextReview}T12:00:00Z`).getTime() +
        24 * 60 * 60 * 1000,
    );
    const { errors } = validateSecurityConfig(makeRoot(), {
      today: afterWindow,
      isDev: true,
    });
    expect(errors.some((e) => e.includes("Security audit is overdue"))).toBe(
      true,
    );
  });
});
