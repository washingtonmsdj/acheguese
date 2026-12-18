import { describe, expect, it } from 'vitest';

import {
  buildWhatsAppUrl,
  normalizeBrazilWhatsAppNumber,
} from '@/shared/utils/contactLinks';

describe('contactLinks WhatsApp fail-closed (onda 299A)', () => {
  it('aceita celular e fixo nacionais, com ou sem DDI 55', () => {
    expect(normalizeBrazilWhatsAppNumber('(71) 99999-0000')).toBe('5571999990000');
    expect(normalizeBrazilWhatsAppNumber('+55 71 99999-0000')).toBe('5571999990000');
    expect(normalizeBrazilWhatsAppNumber('(71) 3222-4444')).toBe('557132224444');
    expect(normalizeBrazilWhatsAppNumber('55 71 3222-4444')).toBe('557132224444');
    expect(buildWhatsAppUrl('(71) 99999-0000', 'Ola')).toBe(
      'https://wa.me/5571999990000?text=Ola',
    );
  });

  it('rejeita numero impossivel em vez de montar wa.me morto', () => {
    for (const invalid of [
      '123',
      '99999-0000',
      '55',
      '55719999900001',
      '123456789012',
      '1234567890123',
      '(00) 99999-0000',
      '(71) 89999-0000',
      '',
      null,
      undefined,
    ]) {
      expect(normalizeBrazilWhatsAppNumber(invalid)).toBeNull();
      expect(buildWhatsAppUrl(invalid)).toBeNull();
    }
  });
});
