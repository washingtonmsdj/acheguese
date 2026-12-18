/**
 * 🧼 SANITIZATION UTILITIES - Funções Reutilizáveis
 *
 * ✅ Sanitização centralizada
 * ✅ Reutilizável em todo o sistema
 * ✅ Proteção contra XSS e dados maliciosos
 *
 * @version 1.0.0 - Production Hardening
 */

/**
 * Sanitiza uma string removendo caracteres perigosos
 */
export function sanitizeString(input: string | null | undefined): string {
  if (!input || typeof input !== "string") return "";

  return input
    .trim()
    .replace(/[<>]/g, "") // Remove HTML básico
    .replace(/javascript:/gi, "") // Remove javascript: URLs
    .replace(/on\w+=/gi, "") // Remove event handlers
    .substring(0, 500); // Limita tamanho
}

/**
 * Sanitiza um array de strings
 */
export function sanitizeArray(input: string | null | undefined): string[] {
  if (!input || typeof input !== "string") return [];

  return input
    .split(",")
    .map((s) => sanitizeString(s))
    .filter((s) => s.length > 0 && s.length <= 100) // Remove vazios e muito longos
    .slice(0, 20); // Máximo 20 itens
}

/**
 * Sanitiza URL
 */
export function sanitizeUrl(
  input: string | null | undefined,
): string | undefined {
  if (!input || typeof input !== "string") return undefined;

  const sanitized = sanitizeString(input);

  // http(s) explicito (qualquer caixa) passa como esta; o leitor
  // (buildWebsiteUrl/resolveSafeHttpUrl) forca HTTPS na exibicao.
  if (/^https?:\/\//i.test(sanitized)) {
    return sanitized;
  }

  // Dominio puro, forma que dono/importacao gravam ("www.loja.com.br",
  // "facebook.com/loja"): o leitor ja aceita e prefixa https, mas o
  // writer descartava em silencio -- site da empresa sumia ao salvar
  // sem o esquema (onda 31, Empresas B). Exige ponto no host p/ nao
  // transformar handle/texto solto ("minhapagina") em URL inventada;
  // protocolo relativo e outros esquemas seguem recusados.
  // Validacao manual do host (sem regex aninhada: gate de seguranca).
  const hostEnd = sanitized.search(/[/?#]/);
  const host = (hostEnd === -1 ? sanitized : sanitized.slice(0, hostEnd))
    .replace(/\.$/, "");
  const labels = host.split(".");
  const bareDomain =
    !/\s/.test(sanitized) &&
    labels.length >= 2 &&
    labels.every((label) => /^[a-z0-9-]+$/i.test(label));
  if (bareDomain) {
    return `https://${sanitized}`;
  }

  return undefined;
}

/**
 * Sanitiza email
 */
export function sanitizeEmail(
  input: string | null | undefined,
): string | undefined {
  if (!input || typeof input !== "string") return undefined;

  const sanitized = sanitizeString(input).toLowerCase();

  // Validação básica de email
  if (!sanitized.match(/^[^\s@]+@[^\s@]+\.[^\s@]+$/)) {
    return undefined;
  }

  return sanitized;
}

/**
 * Sanitiza telefone (formato brasileiro)
 */
export function sanitizePhone(
  input: string | null | undefined,
): string | undefined {
  if (!input || typeof input !== "string") return undefined;

  // Remove tudo exceto números
  const digits = input.replace(/\D/g, "");

  // Codigo do pais (+55) e formato legitimo do gestor; sem remover,
  // "+55 71 99999-9999" tinha 13 digitos e o contato era descartado.
  const numbers =
    (digits.length === 12 || digits.length === 13) && digits.startsWith("55")
      ? digits.slice(2)
      : digits;

  // Deve ter 10 ou 11 dígitos
  if (numbers.length < 10 || numbers.length > 11) {
    return undefined;
  }

  // Formatar: (XX) XXXXX-XXXX ou (XX) XXXX-XXXX
  if (numbers.length === 11) {
    return `(${numbers.slice(0, 2)}) ${numbers.slice(2, 7)}-${numbers.slice(7)}`;
  } else {
    return `(${numbers.slice(0, 2)}) ${numbers.slice(2, 6)}-${numbers.slice(6)}`;
  }
}
