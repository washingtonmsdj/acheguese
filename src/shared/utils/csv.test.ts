import { afterEach, describe, expect, it, vi } from "vitest";
import { buildCsv, downloadCsv, escapeCsvCell } from "./csv";

describe("escapeCsvCell (OWASP CSV injection)", () => {
  it.each([
    ["=1+1", `"'=1+1"`],
    ["+1+1", `"'+1+1"`],
    ["-1+1", `"'-1+1"`],
    ["@SUM(1+1)", `"'@SUM(1+1)"`],
    ["=cmd|' /C calc'!A0", `"'=cmd|' /C calc'!A0"`],
    ["\t=1+1", `"'\t=1+1"`],
    ["\r=1+1", `"'\r=1+1"`],
    ["  =1+1", `"'  =1+1"`],
    [' \t+HYPERLINK("x")', `"' \t+HYPERLINK(""x"")"`],
    ["-5", `"'-5"`],
    ["\u0001=1+1", `"'\u0001=1+1"`],
    ["\t", `"'\t"`],
    [" \r", `"' \r"`],
  ])("neutraliza fórmula %j", (input, expected) => {
    expect(escapeCsvCell(input)).toBe(expected);
  });

  it("não prefixa números/booleanos tipados nem texto comum", () => {
    expect(escapeCsvCell(-5)).toBe('"-5"');
    expect(escapeCsvCell(0)).toBe('"0"');
    expect(escapeCsvCell(true)).toBe('"true"');
    expect(escapeCsvCell("Maria Silva")).toBe('"Maria Silva"');
    expect(escapeCsvCell("a=b")).toBe('"a=b"');
    expect(escapeCsvCell("")).toBe('""');
  });

  it("null/undefined viram célula vazia citada", () => {
    expect(escapeCsvCell(null)).toBe('""');
    expect(escapeCsvCell(undefined)).toBe('""');
  });

  it("dobra aspas e cita separadores/quebras de linha", () => {
    expect(escapeCsvCell('disse "oi", tudo; bem')).toBe(
      '"disse ""oi"", tudo; bem"',
    );
    expect(escapeCsvCell("linha1\nlinha2")).toBe('"linha1\nlinha2"');
  });
});

describe("buildCsv", () => {
  it("monta linhas citadas separadas por \\n, neutralizando fórmulas", () => {
    expect(
      buildCsv([
        ["nome", "obs"],
        ["=1+1", null],
        ["Ana", -3],
      ]),
    ).toBe('"nome","obs"\n"\'=1+1",""\n"Ana","-3"');
  });

  it("sem linhas retorna string vazia", () => {
    expect(buildCsv([])).toBe("");
  });
});

describe("downloadCsv", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.body.replaceChildren();
  });

  it("baixa blob CSV com BOM, nome dado, e revoga a URL", async () => {
    const createObjectURL = vi
      .spyOn(URL, "createObjectURL")
      .mockReturnValue("blob:csv-test");
    const revokeObjectURL = vi
      .spyOn(URL, "revokeObjectURL")
      .mockImplementation(() => undefined);
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => undefined);

    downloadCsv("relatorio.csv", buildCsv([["a"], ["=1+1"]]));

    expect(createObjectURL).toHaveBeenCalledTimes(1);
    const blob = createObjectURL.mock.calls[0][0] as Blob;
    expect(blob.type).toBe("text/csv;charset=utf-8");
    const text = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsText(blob);
    });
    // FileReader consome o BOM; o tamanho prova os 3 bytes dele.
    expect(text).toBe('"a"\n"\'=1+1"');
    expect(blob.size).toBe(new TextEncoder().encode(text).length + 3);
    expect(click).toHaveBeenCalledTimes(1);
    expect(document.querySelector("a")).toBeNull();
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:csv-test");
  });
});
