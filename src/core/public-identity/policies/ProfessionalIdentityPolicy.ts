/**
 * Professional Identity Policy
 * Politica de identidade publica para profissionais.
 */

import type { IdentityPolicy } from '../domain/IdentityPolicy';
import type { EntityType, ValidationResult } from '../domain/types';
import { getReservedForEntityType } from '../utils/reserved-names';
import { fitIdentifierWithSuffix, truncateIdentifier } from '../domain/identifier-fit';

export class ProfessionalIdentityPolicy implements IdentityPolicy {
  readonly entityType: EntityType = 'professional';
  readonly identifierField = 'slug';
  readonly format = 'kebab-case';
  readonly minLength = 2;
  readonly maxLength = 100;
  readonly cooldownDays = 30;
  readonly historyTable = 'professional_slug_history';

  private readonly regex = /^[a-z0-9][a-z0-9-]*[a-z0-9]$/;
  private readonly reservedNames: readonly string[];

  constructor() {
    this.reservedNames = getReservedForEntityType('professional');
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
      return { valid: false, error: `Mínimo ${this.minLength} caracteres` };
    }

    if (identifier.length > this.maxLength) {
      return { valid: false, error: `Máximo ${this.maxLength} caracteres` };
    }

    if (!this.regex.test(identifier)) {
      return { valid: false, error: 'Formato inválido' };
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
    
    if (this.isReserved(slug)) {
      slug = fitIdentifierWithSuffix(slug, '-profissional', this.maxLength, '-');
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
