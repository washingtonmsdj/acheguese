/**
 * Saneamento de salario de vaga (onda 9).
 *
 * A leitura e a escrita de vagas confiavam na linha crua do banco:
 * salario_min/max negativos, NaN ou fracionarios viravam preco exibido e
 * ordenacao, e salario_texto em branco ("   ") era devolvido cru pelo
 * formatSalary, escondendo a faixa real da vaga. Estas funcoes puras sao a
 * unica porta: valor invalido vira ausencia (undefined), nunca e inventado,
 * clampado para um numero plausivel nem exibido como se fosse real.
 */

export const MAX_SALARIO_TEXTO_LENGTH = 120;

/** Centavos de salario: so inteiro finito >= 0 e salario; resto = ausencia. */
export function sanitizeSalaryCents(value: unknown): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value)) return undefined;
  if (!Number.isInteger(value) || value < 0) return undefined;
  return value;
}

/** Texto livre de salario: trim, vazio = ausencia, teto de 120 caracteres. */
export function sanitizeSalarioTexto(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (trimmed.length === 0) return undefined;
  return trimmed.slice(0, MAX_SALARIO_TEXTO_LENGTH);
}

/**
 * Faixa salarial saneada. Faixa invertida (max < min) nao e exibida como
 * intervalo falso: o max e descartado e o min segue como "a partir de".
 */
export function sanitizeSalaryRange(
  min: unknown,
  max: unknown,
): { salarioMin?: number; salarioMax?: number } {
  const salarioMin = sanitizeSalaryCents(min);
  const salarioMax = sanitizeSalaryCents(max);
  if (salarioMin !== undefined && salarioMax !== undefined && salarioMax < salarioMin) {
    return { salarioMin, salarioMax: undefined };
  }
  return { salarioMin, salarioMax };
}
