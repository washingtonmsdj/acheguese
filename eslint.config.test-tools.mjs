import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";

// Lint dedicado a tests/ e tools/, fora do config principal (que ignora
// tests/** e só mira src/api com regras SSOT de produto).
// Ratchet honesto (remedido 2026-12-15 sobre e6b30f6+PR3: 1069 arquivos, 0 erros, 202 warnings em 88 arquivos; baseline original 2026-12-14: 196 warnings):
// categorias legadas ruidosas ficam como warn visível, não erro, para o
// gate nascer verde sem esconder nada. Apertar uma a uma conforme zerar:
// - no-useless-escape/no-regex-spaces: regex que afirmam texto-fonte
// - no-unused-expressions: cadeias expect/operacionais legadas
// - no-async-promise-executor: testes operacionais gate2 legados
// - no-unsafe-finally: cleanup que lança de propósito em tools/supabase
// - ban-ts-comment: 2 @ts-nocheck em tests/integration/tourism
// Erro continua erro: parse, prefer-const, no-empty e o resto do recommended.
// Padrões completos nos dois lados: extensão nova (tests/**/*.js,
// tools/**/*.tsx) entra no lint em vez de sumir em silêncio.
// no-undef: erro em JS/MJS/CJS de tests e tools (typo vira ReferenceError
// e nenhum tsc cobre); em TS/TSX fica off porque o compilador resolve
// nomes e a regra gera falso positivo com tipos. Tests declaram os
// globais do Vitest; tools só node, sem browser vazando.
const CODE_EXTENSIONS = "{ts,tsx,mts,cts,js,jsx,mjs,cjs}";

export default tseslint.config(
  {
    ignores: [
      "**/node_modules/**",
      "tools/templates/**",
      "tests/**/fixtures/**",
      "**/*.generated.ts",
    ],
  },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: [`tests/**/*.${CODE_EXTENSIONS}`, `tools/**/*.${CODE_EXTENSIONS}`],
    languageOptions: {
      ecmaVersion: 2022,
      parser: tseslint.parser,
    },
    rules: {
      "@typescript-eslint/no-unused-vars": [
        "warn",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
      "@typescript-eslint/no-explicit-any": "warn",
      "@typescript-eslint/no-unused-expressions": "warn",
      "@typescript-eslint/ban-ts-comment": "warn",
      "no-useless-escape": "warn",
      "no-regex-spaces": "warn",
      "no-async-promise-executor": "warn",
      "no-unsafe-finally": "warn",
      // Regex de ANSI (\x1b) em tools/ci é intencional.
      "no-control-regex": "warn",
      "no-undef": "off",
    },
  },
  {
    files: [`tests/**/*.${CODE_EXTENSIONS}`],
    languageOptions: {
      globals: { ...globals.node, ...globals.browser, ...globals.vitest },
    },
  },
  {
    files: [`tools/**/*.${CODE_EXTENSIONS}`],
    languageOptions: {
      globals: { ...globals.node },
    },
  },
  {
    files: ["tests/**/*.{js,jsx,mjs,cjs}", "tools/**/*.{js,jsx,mjs,cjs}"],
    rules: {
      "no-undef": "error",
    },
  },
);
