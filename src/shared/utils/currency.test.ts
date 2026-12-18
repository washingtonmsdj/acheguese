/**
 * @fileoverview Testes unitários para formatação monetária
 * @module shared/utils/currency.test
 */

import { describe, it, expect } from 'vitest';
import {
  formatBrl,
  formatBrlCompact,
  formatBrlFromCents,
  formatBrlFromCentsNoCents,
  formatBrlNoCents,
  formatCurrencyFromCents,
  brlAmountToCents,
  centsToBrlAmount,
  roundBrlAmount,
  parseBrlInput,
  formatBrlInput,
} from './currency';

describe('currency', () => {
  describe('formatBrl', () => {
    it('deve formatar valor em reais', () => {
      expect(formatBrl(100)).toBe('R$\xa0100,00');
    });

    it('deve formatar centavos corretamente', () => {
      expect(formatBrl(99.99)).toBe('R$\xa099,99');
    });

    it('deve formatar zero', () => {
      expect(formatBrl(0)).toBe('R$\xa00,00');
    });

    it('deve formatar valores negativos', () => {
      expect(formatBrl(-50)).toBe('-R$\xa050,00');
    });

    it('deve formatar valores grandes', () => {
      expect(formatBrl(1000000)).toBe('R$\xa01.000.000,00');
    });
  });

  describe('formatBrlCompact', () => {
    it('deve formatar valores pequenos normalmente', () => {
      expect(formatBrlCompact(100)).toBe('R$\xa0100,00');
      expect(formatBrlCompact(999)).toBe('R$\xa0999,00');
    });

    it('deve formatar valores grandes de forma compacta', () => {
      // Valores >= 1000 usam notação compacta
      const result = formatBrlCompact(1500);
      expect(result).toContain('R$');
    });

    it('deve formatar milhares de forma compacta', () => {
      const result = formatBrlCompact(15000);
      expect(result).toContain('R$');
    });

    it('deve formatar milhões de forma compacta', () => {
      const result = formatBrlCompact(1500000);
      expect(result).toContain('R$');
    });

    it('deve formatar zero', () => {
      expect(formatBrlCompact(0)).toBe('R$\xa00,00');
    });
  });

  describe('formatBrlNoCents', () => {
    it('deve formatar valores sem centavos', () => {
      expect(formatBrlNoCents(100)).toBe('R$\xa0100');
      expect(formatBrlNoCents(1234.56)).toBe('R$\xa01.235');
    });
  });

  describe('formatBrlFromCents', () => {
    it('deve formatar centavos como reais', () => {
      expect(formatBrlFromCents(12345)).toBe('R$\xa0123,45');
    });
  });

  describe('formatBrlFromCentsNoCents', () => {
    it('deve formatar centavos como reais sem centavos', () => {
      expect(formatBrlFromCentsNoCents(12345)).toBe('R$\xa0123');
    });
  });

  describe('fail-closed', () => {
    it('não-finito nunca vira R$ NaN/∞ exibido', () => {
      expect(() => formatBrl(Number.NaN)).toThrow(RangeError);
      expect(() => formatBrl(Number.POSITIVE_INFINITY)).toThrow(RangeError);
      expect(() => formatBrlNoCents(Number.NaN)).toThrow(RangeError);
      expect(() => formatBrlCompact(Number.NaN)).toThrow(RangeError);
    });

    it('-0 não é dívida de zero', () => {
      expect(formatBrl(-0)).toBe('R$\xa00,00');
      expect(formatBrlFromCents(-0)).toBe('R$\xa00,00');
    });

    it('centavo fracionado ou inseguro não é dinheiro', () => {
      expect(() => formatBrlFromCents(123.4)).toThrow(RangeError);
      expect(() => formatBrlFromCents(Number.MAX_SAFE_INTEGER + 1)).toThrow(
        RangeError,
      );
      expect(() => formatBrlFromCentsNoCents(Number.NaN)).toThrow(RangeError);
    });

    it('compacto vale também para negativo grande', () => {
      expect(formatBrlCompact(-1500)).toContain('mil');
    });
  });

  describe('formatCurrencyFromCents', () => {
    it('formata moeda dinâmica a partir de centavos inteiros', () => {
      expect(formatCurrencyFromCents(12345, 'BRL')).toBe('R$\xa0123,45');
      expect(formatCurrencyFromCents(12345, 'usd')).toContain('123,45');
      expect(formatCurrencyFromCents(12345, null)).toBe('R$\xa0123,45');
      expect(formatCurrencyFromCents(0, 'BRL')).toBe('R$\xa00,00');
    });

    it('código inválido ou centavo quebrado vira ausência, não exceção', () => {
      expect(formatCurrencyFromCents(12345, 'BR')).toBeNull();
      expect(formatCurrencyFromCents(12345, 'reais')).toBeNull();
      expect(formatCurrencyFromCents(123.4, 'BRL')).toBeNull();
      expect(formatCurrencyFromCents(Number.NaN, 'BRL')).toBeNull();
      expect(formatCurrencyFromCents('12345', 'BRL')).toBeNull();
    });
  });

  describe('roundBrlAmount', () => {
    it('arredonda para 2 casas e normaliza -0', () => {
      expect(roundBrlAmount(10.999)).toBe(11);
      expect(roundBrlAmount(-0.001)).toBe(0);
      expect(Object.is(roundBrlAmount(-0.001), -0)).toBe(false);
    });

    it('não-finito lança com o nome do campo', () => {
      expect(() => roundBrlAmount(Number.NaN, 'total')).toThrow(
        'total must be a valid number.',
      );
    });
  });

  describe('brlAmountToCents/centsToBrlAmount', () => {
    it('converte nos dois sentidos, inclusive ajuste negativo', () => {
      expect(brlAmountToCents(22)).toBe(2200);
      expect(brlAmountToCents(-4.5)).toBe(-450);
      expect(centsToBrlAmount(2200)).toBe(22);
      expect(centsToBrlAmount(-450)).toBe(-4.5);
      expect(Object.is(brlAmountToCents(-0.001), 0)).toBe(true);
    });

    it('não-finito e centavos inseguros lançam, nunca NaN', () => {
      expect(() => brlAmountToCents(Number.NaN, 'price')).toThrow(
        'price must be a valid number.',
      );
      expect(() => brlAmountToCents(1e21)).toThrow(RangeError);
      expect(() => centsToBrlAmount(123.4)).toThrow(RangeError);
    });
  });

  describe('parseBrlInput/formatBrlInput (entrada PT-BR)', () => {
    it('aceita milhar com ponto e decimal com vírgula', () => {
      expect(parseBrlInput('1.234,56')).toBe(1234.56);
      expect(parseBrlInput('1.234.567,89')).toBe(1234567.89);
      expect(parseBrlInput('R$ 1.234,56')).toBe(1234.56);
    });

    it('aceita decimal com vírgula ou com ponto, e inteiro', () => {
      expect(parseBrlInput('25,50')).toBe(25.5);
      expect(parseBrlInput('25,5')).toBe(25.5);
      expect(parseBrlInput('25.50')).toBe(25.5);
      expect(parseBrlInput('1234.56')).toBe(1234.56);
      expect(parseBrlInput('25')).toBe(25);
      expect(parseBrlInput('0,00')).toBe(0);
      expect(parseBrlInput(' 25,50 ')).toBe(25.5);
    });

    it('ponto com 3 dígitos é milhar, não decimal', () => {
      expect(parseBrlInput('1.234')).toBe(1234);
      expect(parseBrlInput('25.505')).toBe(25505);
    });

    it('inválido vira null, nunca número adivinhado', () => {
      for (const invalid of [
        '',
        'abc',
        '1.23,45',
        '25,505',
        '1,234.56',
        '25,50,00',
        ',50',
        '25,',
        '1..234,56',
      ]) {
        expect(parseBrlInput(invalid), invalid).toBeNull();
      }
    });

    it('preserva sinal e normaliza -0 (regra de sinal é de quem chama)', () => {
      expect(parseBrlInput('-25,50')).toBe(-25.5);
      expect(Object.is(parseBrlInput('-0,00'), 0)).toBe(true);
    });

    it('formatBrlInput inicializa o campo com vírgula e milhar', () => {
      expect(formatBrlInput(1234.56)).toBe('1.234,56');
      expect(formatBrlInput(25.5)).toBe('25,50');
      expect(formatBrlInput(0)).toBe('0,00');
      expect(parseBrlInput(formatBrlInput(1234.56))).toBe(1234.56);
    });

    it('formatBrlInput não arredonda calado nem exibe NaN', () => {
      expect(() => formatBrlInput(25.505)).toThrow(RangeError);
      expect(() => formatBrlInput(Number.NaN)).toThrow(RangeError);
    });
  });
});
