/**
 * ESLint Security Configuration
 *
 * Focused security gate:
 * - block exploitable patterns (XSS, eval, unsafe regex)
 * - keep non-security style/type noise out of this pipeline
 */

import js from "@eslint/js";
import tseslint from "typescript-eslint";
import security from "eslint-plugin-security";
import noUnsanitized from "eslint-plugin-no-unsanitized";

export default [
  {
    ignores: [
      "dist/**",
      ".archive/**",
      "testsprite_tests/**",
      "coverage/**",
      "templates/**",
      "scripts/**",
      "tests/**",
      "e2e/**",
      // Test code that lives inside src/ is out of scope for this gate, the
      // same way tests/** and e2e/** already are: specs run at test time
      // over the repo's own files, never over untrusted input at runtime.
      "**/*.spec.ts",
      "**/*.spec.tsx",
      "**/*.test.ts",
      "**/*.test.tsx",
      "**/__tests__/**",
      "eslint-rules/**",
      "public/**",
      "*.cjs",
      "*.js",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    plugins: {
      security,
      "no-unsanitized": noUnsanitized,
    },
    rules: {
      // Security-only profile: silence non-security static analysis noise.
      "@typescript-eslint/no-unused-vars": "off",
      "@typescript-eslint/no-explicit-any": "off",
      "@typescript-eslint/no-require-imports": "off",
      "@typescript-eslint/ban-ts-comment": "off",
      "@typescript-eslint/no-unused-expressions": "off",
      "no-undef": "off",
      "prefer-const": "off",
      "no-async-promise-executor": "off",
      "no-useless-escape": "off",

      // Critical blockers.
      "no-unsanitized/property": [
        "error",
        {
          escape: {
            methods: ["DOMPurify.sanitize"],
          },
        },
      ],
      "no-eval": "error",
      "no-implied-eval": "error",
      "no-new-func": "error",
      "security/detect-unsafe-regex": "error",

      // Informational.
      "security/detect-non-literal-regexp": "warn",
      "security/detect-object-injection": "warn",
      "security/detect-possible-timing-attacks": "warn",
    },
  },
  {
    files: ["**/SafeHtml.tsx", "**/safeSvg.ts"],
    rules: {
      "no-unsanitized/property": "off",
    },
  },
  {
    // Governed exceptions for security/detect-unsafe-regex, audited one by
    // one (onda-pc-1, frente varreduras). The rule's star-height heuristic
    // flags any quantifier over a group that itself contains a quantifier;
    // in each file below the quantified classes are disjoint from the
    // literal separators (dots, colons, hyphens, slashes), so the parse is
    // deterministic and matching is linear — there is no exponential
    // backtracking path. Inputs are short and bounded (URL hostnames, a
    // user-typed price, a slug, an HH:MM time). The rule stays "error" for
    // every other file; a new file or a new pattern elsewhere still fails
    // the gate. Revisit an entry only with the same per-pattern analysis.
    files: [
      // BR price: ^(\d{1,3}(?:\.\d{3})*|\d+)(?:,(\d{1,2}))?$ — thousands
      // groups separated by literal dots; digits cannot feed the dot group.
      "src/app/pages/nordeste/useCart.ts",
      // Google host suffix, source URL form and dotted-quad IPv4 — dots,
      // colons and slashes are outside the quantified character classes.
      "src/core/business/dataProvenance.ts",
      // Slug: ^[a-z0-9]+(?:-[a-z0-9]+)*$ — hyphens are not in the segment
      // class, so each segment boundary is forced.
      "src/core/classifieds/jobs/services/vagaQuantityExpiry.ts",
      // Quiet-hours time HH:MM[:SS] (client mirror and Edge source) —
      // colons are literal separators outside \d.
      "src/core/notifications/services/NotificationPreferencesService.ts",
      "supabase/functions/_shared/quietHours.ts",
    ],
    rules: {
      "security/detect-unsafe-regex": "off",
    },
  },
];
