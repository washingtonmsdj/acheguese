import { describe, expect, it } from 'vitest';

import { sanitizeUrl } from '@/shared/utils/sanitization';

describe('sanitizeUrl', () => {
  it('aceita http(s) explicito em qualquer caixa', () => {
    expect(sanitizeUrl('https://www.loja.com.br')).toBe('https://www.loja.com.br');
    expect(sanitizeUrl('http://loja.com.br')).toBe('http://loja.com.br');
    expect(sanitizeUrl('HTTPS://loja.com.br')).toBe('HTTPS://loja.com.br');
  });

  it('dominio puro nao some ao salvar: ganha https como no leitor', () => {
    // Regressao onda 31 (Empresas B): buildWebsiteUrl ja aceitava
    // dominio puro, mas o writer (business.mutations) descartava em
    // silencio -- site digitado sem esquema sumia da empresa.
    expect(sanitizeUrl('www.loja.com.br')).toBe('https://www.loja.com.br');
    expect(sanitizeUrl('loja.com.br/cardapio')).toBe('https://loja.com.br/cardapio');
    expect(sanitizeUrl('facebook.com/loja')).toBe('https://facebook.com/loja');
    expect(sanitizeUrl('  www.loja.com.br  ')).toBe('https://www.loja.com.br');
  });

  it('recusa esquema perigoso, protocolo relativo e texto sem dominio', () => {
    expect(sanitizeUrl('javascript:alert(1)')).toBeUndefined();
    expect(sanitizeUrl('//evil.example/loja')).toBeUndefined();
    expect(sanitizeUrl('minhapagina')).toBeUndefined();
    expect(sanitizeUrl('minha loja.com.br')).toBeUndefined();
    expect(sanitizeUrl('')).toBeUndefined();
    expect(sanitizeUrl(null)).toBeUndefined();
    expect(sanitizeUrl(undefined)).toBeUndefined();
  });
});
