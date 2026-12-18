/**
 * Business Identity Policy
 * Política para empresas: slug, kebab-case, hífen
 */

import type { IdentityPolicy } from '../domain/IdentityPolicy';
import type { EntityType, ValidationResult } from '../domain/types';
import { getReservedForEntityType } from '../utils/reserved-names';
import { fitIdentifierWithSuffix, truncateIdentifier } from '../domain/identifier-fit';

export class BusinessIdentityPolicy implements IdentityPolicy {
  readonly entityType: EntityType = 'business';
  readonly identifierField = 'slug';
  readonly format = 'kebab-case';
  readonly minLength = 3;
  readonly maxLength = 60;
  readonly cooldownDays = 0;
  // Sem tabela de historico: business_slug_history foi removida do schema
  // (migration 20260523120000), BusinessIdentityAdapter.recordChange e
  // no-op e getHistory devolve []. Era 'business_data' (tabela principal)
  // -- forma generica que escapava do ratchet SSOT (onda 24) e do
  // check:ssot; qualquer writer generico de historico gravaria direto na
  // tabela principal, fora da autoridade de escrita de Empresas.
  readonly historyTable = null;


  private readonly regex = /^[a-z0-9][a-z0-9-]*[a-z0-9]$/;
  private readonly reservedNames: readonly string[];

  constructor() {
    this.reservedNames = getReservedForEntityType('business');
  }

  normalize(name: string): string {
    const normalized = name
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim()
      .replace(/[^\w\s-]/g, '')
      .replace(/[\s_]+/g, '-')
      .replace(/-+/g, '-') // Remove hífens duplicados
      .replace(/^-+|-+$/g, '');
    // Nome longo não inviabiliza a geração: nasce no máximo da policy.
    return truncateIdentifier(normalized, this.maxLength, '-');
  }

  validate(identifier: string): ValidationResult {
    if (!identifier || identifier.length < this.minLength) {
      return {
        valid: false,
        error: `Mínimo ${this.minLength} caracteres`,
      };
    }

    if (identifier.length > this.maxLength) {
      return {
        valid: false,
        error: `Máximo ${this.maxLength} caracteres`,
      };
    }

    if (!this.regex.test(identifier)) {
      return {
        valid: false,
        error: 'Formato inválido. Use apenas letras minúsculas, números e hífen',
      };
    }

    return { valid: true };
  }

  isReserved(identifier: string): boolean {
    return this.reservedNames.includes(identifier.toLowerCase());
  }

  getReservedNames(): readonly string[] {
    return this.reservedNames;
  }

  suggest(name: string, existingSlugs: string[]): string {
    let slug = this.normalize(name);

    // Se é reservado, adiciona sufixo (cabendo no máximo da policy)
    if (this.isReserved(slug)) {
      slug = fitIdentifierWithSuffix(slug, '-empresa', this.maxLength, '-');
    }

    if (!existingSlugs.includes(slug)) {
      return slug;
    }

    let counter = 1;
    while (existingSlugs.includes(fitIdentifierWithSuffix(slug, `-${counter}`, this.maxLength, '-'))) {
      counter++;
    }
    return fitIdentifierWithSuffix(slug, `-${counter}`, this.maxLength, '-');
  }
}
