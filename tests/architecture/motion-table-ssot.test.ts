import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { readFileSync } from "node:fs";
import {
  MOTION_DURATION_MS,
  MOTION_DURATION_S,
  MOTION_EASE_STANDARD,
  MOTION_EXPRESSIVE_DURATION_MS,
  MOTION_EXPRESSIVE_DURATION_S,
  MOTION_TRANSITION,
} from "@/shared/constants/motion";
import { TABLE_CLASS_NAMES } from "@/shared/constants/table";

const read = (path: string) => readFileSync(path, "utf8");

describe("motion SSOT", () => {
  it("mirrors the CSS duration/ease tokens exactly", () => {
    const css = read("src/index.css");
    for (const [name, ms] of Object.entries(MOTION_DURATION_MS)) {
      expect(css).toContain(`--duration-${name}: ${ms}ms;`);
    }
    expect(css).toContain(
      `--ease-standard: cubic-bezier(${MOTION_EASE_STANDARD.join(", ")});`,
    );
  });

  it("exposes every duration through THEME.transition", () => {
    const theme = read("src/styles/theme.ts");
    for (const name of Object.keys(MOTION_DURATION_MS)) {
      expect(theme).toContain(
        `${name}: "var(--duration-${name}) var(--ease-standard)"`,
      );
    }
  });

  it("derives seconds and presets from the millisecond scale", () => {
    for (const name of Object.keys(MOTION_DURATION_MS) as Array<
      keyof typeof MOTION_DURATION_MS
    >) {
      expect(MOTION_DURATION_S[name]).toBe(MOTION_DURATION_MS[name] / 1000);
      expect(MOTION_TRANSITION[name].duration).toBe(MOTION_DURATION_S[name]);
      expect(MOTION_TRANSITION[name].ease).toBe(MOTION_EASE_STANDARD);
    }
  });

  it("keeps every framer consumer on the scale, without on-scale literals", () => {
    // Lote de migracao: os 74 literais na escala (0.15/0.2/0.3/0.5) viraram
    // MOTION_DURATION_S.fast/normal/slow/deliberate, mesmo valor. Literal
    // novo na escala e divida: usar a constante. Os fora da escala de
    // interacao (0.35/0.4/0.45/0.6) viraram a escala expressiva, testada
    // abaixo; progresso/loop/ambiente tem baseline congelado.
    const collect = (directory: string): string[] =>
      fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
        const absolute = path.join(directory, entry.name);
        if (entry.isDirectory()) return collect(absolute);
        return /\.(?:ts|tsx)$/.test(entry.name) ? [absolute] : [];
      });
    const offenders: string[] = [];
    let consumers = 0;
    for (const absolute of collect(path.join(process.cwd(), "src"))) {
      const source = fs.readFileSync(absolute, "utf8");
      if (/duration:\s*0\.(?:15|2|3|5)(?![0-9])/.test(source)) {
        offenders.push(path.relative(process.cwd(), absolute));
      }
      if (source.includes("from '@/shared/constants/motion'")) consumers += 1;
    }
    expect(offenders).toEqual([]);
    // 3 motion-table + 40 literais na escala + 21 expressiva; so sobe.
    // -1: SearchBar da landing gastronomia deletado (componente morto,
    // sem consumidor) nas ondas 276-310; merge legados+gastro removeu
    // mais consumidores mortos (63 -> 52 medidos no CI).
    // -5: ride-request/* deletado nas ondas 303-349 (componentes mortos,
    // sem consumidor; 52 -> 47 medidos).
    // -2: telas refeitas na identidade nova trocaram framer por CSS (45).
    expect(consumers).toBeGreaterThanOrEqual(45);
  });

  it("keeps the expressive scale at the exact migrated values", () => {
    // Decisao: nao arredondar para a escala de interacao (mudaria o
    // visual de 25 sitios sem QA de design). Valor novo na expressiva
    // exige decisao registrada em motion.ts, nao literal solto.
    expect(MOTION_EXPRESSIVE_DURATION_MS).toEqual({
      compact: 350,
      standard: 400,
      soft: 450,
      extended: 600,
    });
    for (const name of Object.keys(MOTION_EXPRESSIVE_DURATION_MS) as Array<
      keyof typeof MOTION_EXPRESSIVE_DURATION_MS
    >) {
      expect(MOTION_EXPRESSIVE_DURATION_S[name]).toBe(
        MOTION_EXPRESSIVE_DURATION_MS[name] / 1000,
      );
    }
  });

  it("freezes out-of-scale durations to the declared categories", () => {
    const collect = (directory: string): string[] =>
      fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
        const absolute = path.join(directory, entry.name);
        if (entry.isDirectory()) return collect(absolute);
        return /\.(?:ts|tsx)$/.test(entry.name) ? [absolute] : [];
      });
    const seconds: Record<string, number> = {};
    const tailwind: Record<string, number> = {};
    for (const absolute of collect(path.join(process.cwd(), "src"))) {
      const source = fs.readFileSync(absolute, "utf8");
      // Expressivo migrado: literal 0.35/0.4/0.45/0.6 nao volta.
      expect(source).not.toMatch(/duration:\s*0\.(?:35|4|45|6)(?![0-9])/);
      for (const match of source.matchAll(/duration:\s*([0-9]+(?:\.[0-9]+)?)/g)) {
        const value = Number(match[1]);
        // Acima de 10 e dominio em ms (camera de mapa, toast, rota
        // OSRM), fora do sistema de motion; nao entra no baseline.
        if (value <= 10) seconds[match[1]] = (seconds[match[1]] ?? 0) + 1;
      }
      for (const match of source.matchAll(/duration-(\d+)/g)) {
        tailwind[match[1]] = (tailwind[match[1]] ?? 0) + 1;
      }
    }
    // Baseline por categoria: 0 camera instantanea, 1 progresso de
    // ocupacao, 1.2/2 pulso/giro de espera, 10 brilho ambiente.
    // Sitio ou valor novo: atualizar aqui com a categoria nomeada.
    expect(seconds).toEqual({ "0": 1, "1": 2, "1.2": 1, "2": 3, "10": 2 });
    // Tailwind: escala de interacao + decorativos declarados
    // (700 zoom de imagem, 1000 caret OTP). Contagem da escala pode
    // crescer; valor fora dela, nao.
    for (const value of Object.keys(tailwind)) {
      expect(["150", "200", "300", "500", "700", "1000"]).toContain(value);
    }
    expect(tailwind["700"]).toBe(1);
    expect(tailwind["1000"]).toBe(1);
  });
});

describe("table SSOT", () => {
  it("paints the selected row through the real data attribute", () => {
    expect(TABLE_CLASS_NAMES.row).toContain("data-[state=selected]:bg-muted");
    expect(TABLE_CLASS_NAMES.row).not.toContain("date-[");
  });

  it("is consumed by the table primitive for every slot", () => {
    const primitive = read("src/shared/components/ui/table.tsx");
    for (const slot of Object.keys(TABLE_CLASS_NAMES)) {
      expect(primitive).toContain(`TABLE_CLASS_NAMES.${slot}`);
    }
    // Nenhuma classe estrutural redeclarada no primitivo.
    expect(primitive).not.toContain("caption-bottom");
    expect(primitive).not.toContain("date-[");
  });

  it("is reused by the raw admin tables instead of redeclared classes", () => {
    const servicos = read("src/modules/admin/pages/AdminServicos.tsx");
    const territory = read(
      "src/modules/admin/pages/AdminTerritoryManagement.tsx",
    );
    expect(servicos.match(/TABLE_CLASS_NAMES\.base/g)).toHaveLength(2);
    expect(territory).toContain("TABLE_CLASS_NAMES.base");
    expect(servicos).not.toContain('className="min-w-[760px] w-full text-sm"');
    expect(territory).not.toContain('<table className="w-full text-sm">');
  });
});
