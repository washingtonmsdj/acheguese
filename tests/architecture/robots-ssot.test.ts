import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";

interface RobotsSsot {
  CANONICAL_ORIGIN: string;
  REQUIRED_PATHS: readonly string[];
  NON_INDEXABLE_PREFIXES: readonly string[];
  BLOCKED_USER_AGENTS: readonly string[];
  assertNonIndexableSsot: (
    prefixes?: readonly string[],
    requiredPaths?: readonly string[],
  ) => void;
  renderRobotsTxt: () => string;
  parseRobotsGroups: (text: string) => unknown;
  isAllowedByRobots: (parsed: unknown, ua: string, path: string) => boolean;
  assertRobotsMatchesSsot: (text: string) => void;
}

let ssot: RobotsSsot;
const read = (relativePath: string) =>
  fs.readFileSync(path.join(process.cwd(), relativePath), "utf8");

// Fixture do robots anterior a SSOT: grupos Googlebot/Bingbot so com
// Allow: / anulavam todos os Disallow do `*` (RFC 9309: vale so o grupo
// mais especifico) e a linha em branco orfanava os Disallow.
const LEGACY_ROBOTS = `# Achegue-se - Robots.txt
User-agent: *
Allow: /

Disallow: /admin/
Disallow: /conta/
Disallow: /checkout/
Disallow: /pagamento/
Disallow: /central/
Disallow: /api/

Sitemap: https://acheguese.com.br/sitemap.xml

User-agent: Googlebot
Allow: /

User-agent: Bingbot
Allow: /

User-agent: AhrefsBot
Disallow: /
`;

beforeAll(async () => {
  ssot = (await import(
    pathToFileURL(
      path.join(process.cwd(), "tools/release/non-indexable-routes.mjs"),
    ).href
  )) as RobotsSsot;
});

describe("robots/sitemap SSOT", () => {
  it("keeps public/robots.txt byte-identical to the generated SSOT output", () => {
    expect(read("public/robots.txt")).toBe(ssot.renderRobotsTxt());
    expect(() =>
      ssot.assertRobotsMatchesSsot(read("public/robots.txt")),
    ).not.toThrow();
  });

  it("denies every non-indexable prefix (exact and child) to *, Googlebot and Bingbot", () => {
    const parsed = ssot.parseRobotsGroups(ssot.renderRobotsTxt());
    expect(ssot.NON_INDEXABLE_PREFIXES).toHaveLength(18);
    expect(ssot.NON_INDEXABLE_PREFIXES).not.toContain("/modal-auth");
    for (const ua of ["*", "Googlebot", "Bingbot"]) {
      for (const prefix of ssot.NON_INDEXABLE_PREFIXES) {
        expect(
          ssot.isAllowedByRobots(parsed, ua, prefix),
          `${ua} ${prefix}`,
        ).toBe(false);
        expect(
          ssot.isAllowedByRobots(parsed, ua, `${prefix}/filho`),
          `${ua} ${prefix}/filho`,
        ).toBe(false);
      }
      for (const requiredPath of ssot.REQUIRED_PATHS) {
        expect(
          ssot.isAllowedByRobots(parsed, ua, requiredPath),
          `${ua} ${requiredPath}`,
        ).toBe(true);
      }
    }
    // /conta nao pode barrar o vizinho de segmento /contato.
    expect(ssot.isAllowedByRobots(parsed, "Googlebot", "/contato")).toBe(true);
    for (const ua of ssot.BLOCKED_USER_AGENTS) {
      expect(ssot.isAllowedByRobots(parsed, ua, "/")).toBe(false);
      expect(ssot.isAllowedByRobots(parsed, ua, "/contato")).toBe(false);
    }
  });

  it("rejects the legacy robots whose specific groups annulled the Disallow rules", () => {
    // Parser fail-closed: os Disallow orfaos apos a linha em branco lancam.
    expect(() => ssot.parseRobotsGroups(LEGACY_ROBOTS)).toThrow(/orphan/);
    expect(() => ssot.assertRobotsMatchesSsot(LEGACY_ROBOTS)).toThrow();
    // Mesmo sem a linha em branco, Googlebot cairia no grupo proprio.
    const noBlank = LEGACY_ROBOTS.replace(
      "Allow: /\n\nDisallow:",
      "Allow: /\nDisallow:",
    );
    const parsed = ssot.parseRobotsGroups(noBlank);
    expect(ssot.isAllowedByRobots(parsed, "Googlebot", "/admin")).toBe(true);
    expect(ssot.isAllowedByRobots(parsed, "Bingbot", "/conta/seguranca")).toBe(
      true,
    );
    expect(() => ssot.assertRobotsMatchesSsot(noBlank)).toThrow(/allowlist/);
  });

  it("fails closed on mutations that used to stay green", () => {
    const generated = ssot.renderRobotsTxt();
    const mutations: Array<[string, string]> = [
      [
        "specific Googlebot group",
        `${generated}\nUser-agent: Googlebot\nAllow: /\n`,
      ],
      ["removed Disallow", generated.replace("Disallow: /admin$\n", "")],
      [
        "unanchored /conta barring /contato",
        generated.replace(
          "Disallow: /conta$\nDisallow: /conta/\n",
          "Disallow: /conta\n",
        ),
      ],
      [
        "blank line orphaning Disallow",
        generated.replace("Allow: /\nDisallow:", "Allow: /\n\nDisallow:"),
      ],
      [
        "hand-edited drift",
        generated.replace("Disallow: /login/", "Disallow: /login-lixo/"),
      ],
      [
        "unknown directive",
        generated.replace("Allow: /", "Allow: /\nCrawl-delay: 1"),
      ],
      ["duplicate group", `${generated}\nUser-agent: AhrefsBot\nDisallow: /\n`],
    ];
    for (const [label, mutated] of mutations) {
      expect(() => ssot.assertRobotsMatchesSsot(mutated), label).toThrow();
    }
  });

  it("validates the SSOT itself: duplicates, malformed and required-path collisions", () => {
    expect(() => ssot.assertNonIndexableSsot(["/conta", "/conta"])).toThrow(
      /duplicate/,
    );
    expect(() => ssot.assertNonIndexableSsot(["/conta/"])).toThrow(
      /must match/,
    );
    expect(() => ssot.assertNonIndexableSsot(["/"])).toThrow(/must match/);
    expect(() => ssot.assertNonIndexableSsot(["/contato"])).toThrow(/collides/);
    expect(() => ssot.assertNonIndexableSsot(["/ba"])).toThrow(/collides/);
    // Vizinho de segmento nao colide.
    expect(() => ssot.assertNonIndexableSsot(["/conta"])).not.toThrow();
  });

  it("is the single source consumed by the sitemap validator and generator", () => {
    const validator = read("tools/release/validate-production-sitemap.mjs");
    expect(validator).toContain('from "./non-indexable-routes.mjs"');
    expect(validator).toContain("assertRobotsMatchesSsot(robots)");
    expect(validator).not.toContain('"/modal-auth"');
    expect(validator).not.toMatch(/const NON_INDEXABLE_PREFIXES = \[/);
    expect(validator).not.toMatch(/const REQUIRED_PATHS = \[/);

    const pkg = JSON.parse(read("package.json")) as {
      scripts?: Record<string, string>;
    };
    expect(pkg.scripts?.["generate:robots"]).toBe(
      "node tools/release/generate-robots.mjs",
    );
    expect(pkg.scripts?.["test:mvp:architecture"]).toBe(
      "node tools/ci/run-architecture-tests.mjs",
    );
    expect(read("tools/ci/test-selection-registry.mjs")).toContain(
      "tests/architecture/robots-ssot.test.ts",
    );

    // Terceiro conferidor parcial removido: quem guarda e o validador.
    expect(read("tools/release/verify-deploy-ready.mjs")).not.toContain(
      "robots",
    );
  });
});
