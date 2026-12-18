import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import {
  extractScriptTags,
  isExecutableScriptType,
  validateIndexHtmlExecutionSurface,
  validateProductionCspHardening,
} from "../../tools/security/csp-contract";

// Complemento da 299B (que endureceu as diretivas/escopo da CSP): aqui a
// superfície é o index.html — o scanner regex anterior não via
// <script/src=evil>, script sem fechamento, handler com "/" nem
// javascript: ofuscado com entidade/tab, e contava script comentado.
const root = process.cwd();

describe("extração de scripts do index.html (fail-closed)", () => {
  it("enxerga src com separador '/', entidades e '>' dentro de aspas", () => {
    const tags = extractScriptTags(
      '<script/src="https://evil.example/x.js"></script>' +
        '<script data-note="a>b" src="&#47;src/main.tsx"></script>',
    );
    expect(tags.map((tag) => tag.src)).toEqual([
      "https://evil.example/x.js",
      "/src/main.tsx",
    ]);
  });

  it("script sem fechamento é reportado como aberto (executa até o EOF)", () => {
    const [tag] = extractScriptTags("<script>alert(1)");
    expect(tag.closed).toBe(false);
    expect(tag.body).toContain("alert(1)");
  });

  it("script/handler comentado não conta; bloco JSON inerte não é JS", () => {
    const html =
      '<!-- <script src="https://evil.example/x.js"></script> <body onload="x()"> -->' +
      '<script type="application/ld+json">{"@type":"Thing"}</script>';
    expect(extractScriptTags(html)).toHaveLength(1);
    expect(validateIndexHtmlExecutionSurface(html)).toEqual([]);
    expect(isExecutableScriptType("application/ld+json")).toBe(false);
    expect(isExecutableScriptType("module")).toBe(true);
    expect(isExecutableScriptType(undefined)).toBe(true);
  });
});

describe("superfície de execução inline do index.html", () => {
  it("reprova handler com '/', javascript: ofuscado e data:text/html", () => {
    expect(
      validateIndexHtmlExecutionSurface('<body/onload="alert(1)">'),
    ).not.toEqual([]);
    expect(
      validateIndexHtmlExecutionSurface(
        '<a href="jav&#x09;ascript:alert(1)">x</a>',
      ),
    ).not.toEqual([]);
    expect(
      validateIndexHtmlExecutionSurface(
        '<form action="data:text/html,<script>alert(1)</script>"></form>',
      ),
    ).not.toEqual([]);
    expect(
      validateIndexHtmlExecutionSurface(
        '<iframe src="data:text/html,<b>x</b>"></iframe>',
      ),
    ).not.toEqual([]);
    expect(
      validateIndexHtmlExecutionSurface('<base href="https://evil.example/">'),
    ).not.toEqual([]);
    expect(
      validateIndexHtmlExecutionSurface('<iframe srcdoc="<b>x</b>"></iframe>'),
    ).not.toEqual([]);
    expect(
      validateIndexHtmlExecutionSurface('<img src="data:image/png;base64,AA==">'),
    ).toEqual([]);
  });

  it("árvore real: CSP de produção e index.html passam no gate", () => {
    const vercel = JSON.parse(
      readFileSync(resolve(root, "vercel.json"), "utf8"),
    ) as {
      headers: Array<{
        source: string;
        headers: Array<{ key: string; value: string }>;
      }>;
    };
    const csp = vercel.headers
      .flatMap((entry) => entry.headers)
      .find((header) => header.key === "Content-Security-Policy")?.value;
    expect(csp).toBeTruthy();
    expect(validateProductionCspHardening(csp ?? "")).toEqual([]);

    const html = readFileSync(resolve(root, "index.html"), "utf8");
    expect(validateIndexHtmlExecutionSurface(html)).toEqual([]);
    const tags = extractScriptTags(html);
    expect(tags.every((tag) => tag.closed)).toBe(true);
    expect(tags.map((tag) => tag.src)).toEqual([
      "/theme-init.js",
      "/src/main.tsx",
    ]);
  });
});
