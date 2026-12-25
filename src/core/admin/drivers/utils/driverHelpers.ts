/**
 * Driver Helpers
 *
 * Funções utilitárias para manipulação de dados de motoristas.
 * Fail-closed: a linha do servidor não é validada por completo antes de
 * virar DriverRequest, então nenhum helper afirma fato a partir de valor
 * fora do contrato (string "false" não é booleano, data ilegível não é
 * "Invalid Date", nome em branco não tem inicial).
 */

import { formatBrl } from "@/shared/utils/currency";
import type { DriverRequest } from "../sections/types";

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;

function parseDriverDate(dateStr: unknown): Date | null {
  if (typeof dateStr !== "string" || !dateStr.trim()) return null;
  const dateOnly = DATE_ONLY.exec(dateStr.trim());
  if (dateOnly) {
    const [, year, month, day] = dateOnly;
    // Componentes locais: "YYYY-MM-DD" via Date() é UTC e exibe o dia
    // anterior no fuso do Brasil; data impossível (30/02) é rejeitada.
    const parsed = new Date(Number(year), Number(month) - 1, Number(day));
    return parsed.getFullYear() === Number(year) &&
      parsed.getMonth() === Number(month) - 1 &&
      parsed.getDate() === Number(day)
      ? parsed
      : null;
  }
  const parsed = new Date(dateStr);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/**
 * Formata data para exibição; ilegível vira "Data indisponível".
 */
export function formatDate(dateStr: string): string {
  const parsed = parseDriverDate(dateStr);
  if (!parsed) return "Data indisponível";
  return parsed.toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

/**
 * Formata data e hora para exibição; ilegível vira "Data indisponível".
 */
export function formatDateTime(dateStr: string): string {
  const parsed = parseDriverDate(dateStr);
  if (!parsed) return "Data indisponível";
  return parsed.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/**
 * Verifica se motorista está pendente de aprovação.
 * Só afirma com status exato e suspensão comprovadamente falsa.
 */
export function isDriverPending(driver: DriverRequest): boolean {
  return driver.verification_status === "pending" && driver.is_suspended === false;
}

/**
 * Verifica se motorista está aprovado.
 */
export function isDriverApproved(driver: DriverRequest): boolean {
  return driver.verification_status === "verified";
}

/**
 * Verifica se motorista está suspenso (booleano estrito).
 */
export function isDriverSuspended(driver: DriverRequest): boolean {
  return driver.is_suspended === true;
}

/**
 * Verifica se motorista está online.
 * Presença é informativa e vem de driver_availability; só afirma com
 * presença verdadeira e suspensão comprovadamente falsa.
 */
export function isDriverOnline(driver: DriverRequest): boolean {
  return driver.is_online === true && driver.is_suspended === false;
}

/**
 * Obtém iniciais do nome do motorista; sem nome provado, "?".
 */
export function getDriverInitials(name: string): string {
  if (typeof name !== "string" || !name.trim()) return "?";
  return name.trim().charAt(0).toUpperCase();
}

/**
 * Formata valor monetário
 */
export function formatCurrency(value: number): string {
  return formatBrl(value);
}
