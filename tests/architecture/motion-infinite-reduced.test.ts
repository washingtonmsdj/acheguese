import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
// Modulos MVP (business incl. gastronomia, services, events) + shared,
// superficies do lancamento (src/app/pages) e modulos pausados
// (comunidade/mobility em modules e core) — pausado nao e isento:
// ao religar, ja nasce respeitando a preferencia.
const SCOPES = [
  "src/modules/business",
  "src/modules/professionals",
  "src/modules/community-events",
  "src/modules/community-feed",
  "src/modules/community-groups",
  "src/modules/community-issues",
  "src/modules/community-lost-found",
  "src/modules/community-recommendations",
  "src/modules/mobility",
  "src/core/community",
  "src/core/community-events",
  "src/core/community-experience",
  "src/core/community-feed",
  "src/core/community-groups",
  "src/core/community-issues",
  "src/core/community-lost-found",
  "src/core/community-recommendations",
  "src/core/mobility",
  "src/app/pages",
  "src/shared",
];

function collectSourceFiles(directory: string): string[] {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) return collectSourceFiles(absolute);
    return /\.(?:ts|tsx)$/.test(entry.name) ? [absolute] : [];
  });
}

const isSpec = (relative: string) => /\.(?:spec|test)\.tsx?$/.test(relative);
const honorsReducedMotion = (source: string) =>
  /useReducedMotion|prefersReducedMotion/.test(source);

function offendersMatching(pattern: RegExp): string[] {
  return SCOPES.flatMap((scope) => collectSourceFiles(path.join(ROOT, scope)))
    .map((absolute) => ({
      relative: path.normalize(path.relative(ROOT, absolute)),
      source: fs.readFileSync(absolute, "utf8"),
    }))
    .filter(
      ({ relative, source }) =>
        !isSpec(relative) && pattern.test(source) && !honorsReducedMotion(source),
    )
    .map(({ relative }) => relative);
}

describe("animacao infinita/JS respeita movimento reduzido (MVP, lancamento e pausados)", () => {
  it("repeat Infinity so em arquivo que le a preferencia", () => {
    // MotionConfig reducedMotion="user" desliga transform/layout do
    // framer-motion, mas NAO opacidade/cor: keyframes de opacity com
    // repeat Infinity pulsam para sempre sob prefers-reduced-motion,
    // e o CSS global (accessibility-core.css) nao alcanca animacao JS.
    expect(offendersMatching(/repeat:\s*Infinity/)).toEqual([]);
  });

  it("WAAPI e View Transitions so com leitura da preferencia", () => {
    // element.animate() e document.startViewTransition() tambem escapam
    // do CSS global e do MotionConfig.
    expect(offendersMatching(/\.animate\(|startViewTransition/)).toEqual([]);
  });
});
