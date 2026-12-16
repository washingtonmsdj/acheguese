import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
// Modulos MVP (business incl. gastronomia, services, events) + shared,
// que e a superficie que eles montam.
const SCOPES = [
  "src/modules/business",
  "src/modules/professionals",
  "src/modules/community-events",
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

describe("animacao infinita/JS respeita movimento reduzido nos modulos MVP", () => {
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
