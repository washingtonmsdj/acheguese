import { readFileSync } from "node:fs";
import path from "node:path";
import { act, renderHook } from "@testing-library/react";
import { useForm } from "react-hook-form";
import { describe, expect, it, vi } from "vitest";
import {
  formatCommaList,
  parseCommaList,
  useCommaListText,
} from "../useCommaListText";

describe("parseCommaList/formatCommaList", () => {
  it("parseia trimando e descartando itens vazios", () => {
    expect(parseCommaList(" wifi , , acessibilidade ,")).toEqual([
      "wifi",
      "acessibilidade",
    ]);
    expect(parseCommaList("")).toEqual([]);
    expect(formatCommaList(["wifi", "acessibilidade"])).toBe(
      "wifi, acessibilidade",
    );
    expect(formatCommaList(undefined)).toBe("");
  });
});

describe("useCommaListText", () => {
  it("preserva o texto cru enquanto digita e só parseia no blur", () => {
    const onCommit = vi.fn();
    const { result } = renderHook(() =>
      useCommaListText({ value: ["wifi"], onCommit, resetKey: "biz-1" }),
    );
    expect(result.current.text).toBe("wifi");

    // Vírgula + espaço finais não podem ser apagados no meio da digitação.
    act(() => result.current.onChange("wifi, "));
    expect(result.current.text).toBe("wifi, ");
    expect(result.current.hasUncommittedText).toBe(true);
    expect(onCommit).not.toHaveBeenCalled();

    act(() => result.current.onChange("wifi, estacionamento,"));
    expect(result.current.text).toBe("wifi, estacionamento,");

    act(() => result.current.onBlur());
    expect(onCommit).toHaveBeenCalledWith(["wifi", "estacionamento"]);
    expect(result.current.text).toBe("wifi, estacionamento");
  });

  it("commit() faz flush do texto cru sem blur (salvar via Enter)", () => {
    const onCommit = vi.fn();
    const { result } = renderHook(() =>
      useCommaListText({ value: [], onCommit, resetKey: "biz-1" }),
    );
    act(() => result.current.onChange("cortes, barba "));
    act(() => result.current.commit());
    expect(onCommit).toHaveBeenCalledWith(["cortes", "barba"]);
    expect(result.current.text).toBe("cortes, barba");
  });

  it("sincroniza mudança externa sem digitação pendente, mas não sobrescreve texto cru", () => {
    const onCommit = vi.fn();
    const { result, rerender } = renderHook(
      ({ value }: { value: string[] }) =>
        useCommaListText({ value, onCommit, resetKey: "biz-1" }),
      { initialProps: { value: ["wifi"] } },
    );

    rerender({ value: ["wifi", "acessibilidade"] });
    expect(result.current.text).toBe("wifi, acessibilidade");

    act(() => result.current.onChange("wifi, acessibilidade, estac"));
    rerender({ value: ["outra"] });
    expect(result.current.text).toBe("wifi, acessibilidade, estac");
  });

  it("trocar o resetKey descarta o texto cru do registro anterior", () => {
    const onCommit = vi.fn();
    const { result, rerender } = renderHook(
      ({ value, resetKey }: { value: string[]; resetKey: string }) =>
        useCommaListText({ value, onCommit, resetKey }),
      { initialProps: { value: ["wifi"], resetKey: "biz-1" } },
    );
    act(() => result.current.onChange("wifi, digitando"));
    rerender({ value: ["cortes"], resetKey: "biz-2" });
    expect(result.current.text).toBe("cortes");
    expect(result.current.hasUncommittedText).toBe(false);
  });

  it("commit no blur marca o form como dirty (shouldDirty) com a lista parseada", () => {
    const { result } = renderHook(() => {
      const form = useForm<{ especialidades: string[] }>({
        defaultValues: { especialidades: ["wifi"] },
      });
      const comma = useCommaListText({
        value: form.watch("especialidades"),
        onCommit: (items) =>
          form.setValue("especialidades", items, { shouldDirty: true }),
        resetKey: "biz-1",
      });
      return { form, comma };
    });

    expect(result.current.form.formState.isDirty).toBe(false);
    act(() => result.current.comma.onChange("wifi, estacionamento"));
    // Antes do blur o valor canônico não muda; quem protege a digitação da
    // re-hidratação é hasUncommittedText.
    expect(result.current.form.getValues("especialidades")).toEqual(["wifi"]);
    expect(result.current.comma.hasUncommittedText).toBe(true);

    act(() => result.current.comma.onBlur());
    expect(result.current.form.getValues("especialidades")).toEqual([
      "wifi",
      "estacionamento",
    ]);
    expect(result.current.form.formState.isDirty).toBe(true);
    expect(result.current.form.formState.dirtyFields.especialidades).toBe(true);
  });
});

describe("EditarEmpresaPage dirty wiring", () => {
  const source = readFileSync(
    path.join(
      process.cwd(),
      "src/modules/business/pages/EditarEmpresaPage.tsx",
    ),
    "utf8",
  );

  it("toda edição passa pelo setField com shouldDirty (sem setValue solto)", () => {
    expect(source).toContain("{ shouldDirty: true, ...options }");
    // O único form.setValue permitido é o de dentro do helper setField.
    expect(source.match(/form\.setValue\(/g)).toHaveLength(1);
    for (const field of [
      "name",
      "description",
      "category",
      "phone",
      "whatsapp",
      "email",
      "address",
      "latitude",
      "longitude",
      "modos_atendimento",
      "website",
      "instagram",
      "facebook",
      "formas_pagamento",
      "especialidades",
      "facilidades",
      "logo_url",
      "banner_url",
    ]) {
      expect(source).toContain(`setField("${field}"`);
    }
  });

  it("especialidades/facilidades usam texto cru com parse no blur e flush no salvar", () => {
    expect(source).toContain("useCommaListText({");
    expect(source).toContain("onEspecialidadesBlur={especialidadesText.onBlur}");
    expect(source).toContain("onFacilidadesBlur={facilidadesText.onBlur}");
    expect(source).toContain("especialidadesText.commit();");
    expect(source).toContain("facilidadesText.commit();");
    expect(source).toContain(
      "hasUnsavedFields: formDirty || hasUncommittedCommaText",
    );
    // Sem o join/split a cada tecla que apagava a vírgula digitada
    // (o join restante é o do endereço na hidratação).
    expect(source).not.toContain('form.watch("especialidades") || []).join');
    expect(source).not.toContain('form.watch("facilidades") || []).join');
  });
});
