import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { useSSOTMonitoring } from "./useSSOTMonitoring";

const isOk = (value: string) => value === "ok";

describe("useSSOTMonitoring — conformidade nunca inventada (onda 295)", () => {
  it("antes de qualquer análise, compliance é desconhecido (não 100%)", () => {
    const { result } = renderHook(() => useSSOTMonitoring());

    expect(result.current.data.complianceRate).toBeNull();
    expect(result.current.data.lastCheck).toBeNull();
    expect(result.current.data.totalRecords).toBe(0);
  });

  it("análise sem valores validáveis continua sem medição, mas registra a checagem", () => {
    const { result } = renderHook(() => useSSOTMonitoring());

    act(() => {
      result.current.analyzeData([
        { table: "profiles", records: [], validations: [{ column: "role", validator: isOk }] },
        {
          table: "profiles",
          records: [{ id: "1" }, { id: "2", role: "" }],
          validations: [{ column: "role", validator: isOk }],
        },
      ]);
    });

    expect(result.current.data.complianceRate).toBeNull();
    expect(result.current.data.lastCheck).not.toBeNull();
    expect(result.current.data.totalRecords).toBe(2);
  });

  it("denominador é o valor examinado: registro sem o campo não conta como conforme", () => {
    const { result } = renderHook(() => useSSOTMonitoring());

    act(() => {
      result.current.analyzeData([
        {
          table: "profiles",
          records: [{ id: "1", role: "invalido" }, { id: "2" }, { id: "3" }],
          validations: [{ column: "role", validator: isOk }],
        },
      ]);
    });

    // 1 valor examinado, 1 violação => 0% (antes: (3-1)/3 = 67% inventado).
    expect(result.current.data.complianceRate).toBe(0);
    expect(result.current.data.violations).toHaveLength(1);
  });

  it("violação em várias colunas do mesmo registro não gera taxa negativa", () => {
    const { result } = renderHook(() => useSSOTMonitoring());

    act(() => {
      result.current.analyzeData([
        {
          table: "ride_requests",
          records: [{ id: "1", status: "x", payment_method: "y" }],
          validations: [
            { column: "status", validator: isOk },
            { column: "payment_method", validator: isOk },
          ],
        },
      ]);
    });

    expect(result.current.data.complianceRate).toBe(0);
    expect(result.current.data.violations).toHaveLength(2);
  });

  it("valores válidos examinados geram a taxa real", () => {
    const { result } = renderHook(() => useSSOTMonitoring());

    act(() => {
      result.current.analyzeData([
        {
          table: "profiles",
          records: [
            { id: "1", role: "ok" },
            { id: "2", role: "ok" },
            { id: "3", role: "ok" },
            { id: "4", role: "invalido" },
          ],
          validations: [{ column: "role", validator: isOk }],
        },
      ]);
    });

    expect(result.current.data.complianceRate).toBe(75);
  });
});
