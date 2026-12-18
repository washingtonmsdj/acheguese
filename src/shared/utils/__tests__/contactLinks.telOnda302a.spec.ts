import { describe, expect, it } from 'vitest';

import { buildTelUrl } from '@/shared/utils/contactLinks';

describe('buildTelUrl (onda 302A)', () => {
  it('rejeita número impossível em vez de montar tel: morto/errado', () => {
    expect(buildTelUrl('123')).toBeNull();
    expect(buildTelUrl('55')).toBeNull();
    expect(buildTelUrl('99999-0000')).toBeNull(); // sem DDD
    expect(buildTelUrl('(00) 99999-0000')).toBeNull(); // DDD inválido
    expect(buildTelUrl('(71) 89999-0000')).toBeNull(); // celular 11 dígitos sem o 9
    expect(buildTelUrl('123456789012')).toBeNull(); // 12 dígitos sem DDI 55
    expect(buildTelUrl(null)).toBeNull();
    expect(buildTelUrl('')).toBeNull();
  });

  it('mantém nacional válido (celular e fixo) no formato atual', () => {
    expect(buildTelUrl('(71) 99999-0000')).toBe('tel:71999990000');
    expect(buildTelUrl('(71) 3333-4444')).toBe('tel:7133334444');
  });

  it('normaliza DDI 55 para E.164 discável', () => {
    expect(buildTelUrl('+55 (71) 99999-0000')).toBe('tel:+5571999990000');
    expect(buildTelUrl('557133334444')).toBe('tel:+557133334444');
    expect(buildTelUrl('+55 123')).toBeNull();
  });

  it('preserva números de serviço BR sem DDD legítimos p/ empresas', () => {
    expect(buildTelUrl('0800 123 4567')).toBe('tel:08001234567');
    expect(buildTelUrl('0300 123 4567')).toBe('tel:03001234567');
    expect(buildTelUrl('4003-1234')).toBe('tel:40031234');
    expect(buildTelUrl('3003-1234')).toBe('tel:30031234');
    expect(buildTelUrl('0800 123')).toBeNull();
  });
});
