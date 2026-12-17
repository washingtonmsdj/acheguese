/**
 * Identity Policy - Interface
 * Define contrato para políticas de identidade por tipo de entidade
 */

import type { EntityType, ValidationResult } from './types';

export interface IdentityPolicy {
  readonly entityType: EntityType;
  readonly identifierField: string;
  readonly format: string;
  readonly minLength: number;
  readonly maxLength: number;
  readonly cooldownDays: number;
  /**
   * Tabela de historico do identificador, ou null quando a entidade nao
   * tem tabela de historico. Nunca apontar para a tabela principal da
   * entidade: um writer generico de historico gravaria nela (bypass da
   * autoridade de escrita). Onda 25 (Empresas B): business era
   * 'business_data' sem consumidor -- business_slug_history foi removida
   * do schema (migration 20260523120000) e o adapter nao grava historico.
   */
  readonly historyTable: string | null;

  /**
   * Normaliza um nome para o formato do identificador
   */
  normalize(name: string): string;

  /**
   * Valida se um identificador está no formato correto
   */
  validate(identifier: string): ValidationResult;

  /**
   * Verifica se um nome é reservado para este tipo de entidade
   */
  isReserved(identifier: string): boolean;

  /**
   * Retorna lista de nomes reservados para este tipo
   */
  getReservedNames(): readonly string[];

  /**
   * Gera sugestão de identificador a partir de um nome
   */
  suggest(name: string, existingIdentifiers: string[]): string;
}
