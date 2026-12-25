/**
 * CSV SSOT — única implementação de escape/build/download de CSV do app.
 *
 * Segurança (OWASP CSV Injection): planilhas (Excel/Sheets/LibreOffice)
 * executam células cujo texto começa com `=`, `+`, `-`, `@`, tab ou CR —
 * inclusive após espaços/controles iniciais, que a planilha ignora ao
 * interpretar a fórmula. Toda célula de texto nessas condições recebe o
 * prefixo `'` (apóstrofo), que força leitura como texto literal.
 * Números/booleanos tipados não são fórmulas e nunca recebem prefixo
 * (ex.: métrica negativa `-5` continua `-5`); strings numéricas com sinal
 * (`"-5"`) são texto não confiável e são neutralizadas.
 *
 * Formato: toda célula é sempre citada com `"` e aspas internas são
 * dobradas (`""`), o que também neutraliza vírgula, `;` e quebras de linha
 * dentro do valor. `null`/`undefined` viram célula vazia citada (`""`).
 */

export type CsvCellValue = string | number | boolean | null | undefined;

/**
 * Gatilhos de fórmula após espaços/controles iniciais (OWASP).
 * Os controles são intencionais: a planilha os ignora antes da fórmula.
 * Scan manual (sem regex): o gate lint:security roda com
 * --no-inline-config e reprova regex com controle (no-control-regex),
 * sem aceitar disable pontual.
 */
function isSkippablePrefixCode(code: number): boolean {
  // Controles C0 + whitespace Unicode (o conjunto de \s em JS).
  return (
    code <= 0x1f ||
    code === 0x20 ||
    code === 0xa0 ||
    code === 0x1680 ||
    (code >= 0x2000 && code <= 0x200a) ||
    code === 0x2028 ||
    code === 0x2029 ||
    code === 0x202f ||
    code === 0x205f ||
    code === 0x3000 ||
    code === 0xfeff
  );
}

function hasFormulaTrigger(raw: string): boolean {
  let sawTabOrCr = false;
  let i = 0;
  while (i < raw.length && isSkippablePrefixCode(raw.charCodeAt(i))) {
    const code = raw.charCodeAt(i);
    if (code === 0x09 || code === 0x0d) sawTabOrCr = true; // tab / CR
    i += 1;
  }
  // Tab/CR no prefixo já é gatilho por si (OWASP), mesmo sem fórmula depois.
  if (sawTabOrCr) return true;
  const first = raw.charCodeAt(i); // NaN fora da string: comparações falsas
  return first === 0x3d || first === 0x2b || first === 0x2d || first === 0x40;
}

export function escapeCsvCell(value: CsvCellValue): string {
  if (value === null || value === undefined) return '""';
  const raw = String(value);
  const formulaSafe =
    typeof value === "string" && hasFormulaTrigger(raw) ? `'${raw}` : raw;
  return `"${formulaSafe.replace(/"/g, '""')}"`;
}

export function buildCsv(
  rows: ReadonlyArray<ReadonlyArray<CsvCellValue>>,
): string {
  return rows.map((row) => row.map(escapeCsvCell).join(",")).join("\n");
}

/**
 * Baixa `content` como arquivo CSV (BOM UTF-8 p/ Excel pt-BR).
 * O conteúdo deve vir de `buildCsv` — nunca montar CSV manualmente.
 */
export function downloadCsv(filename: string, content: string): void {
  const blob = new Blob([`\uFEFF${content}`], {
    type: "text/csv;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  try {
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
  } finally {
    anchor.remove();
    URL.revokeObjectURL(url);
  }
}
