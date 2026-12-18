import { describe, expect, it } from 'vitest';

import {
  buildFacebookUrl,
  buildInstagramUrl,
  buildLinkedInUrl,
  buildMailtoShareUrl,
  buildMailtoUrl,
  buildTelUrl,
  buildWebsiteUrl,
  buildWhatsAppUrl,
} from '@/shared/utils/contactLinks';

describe('contactLinks', () => {
  it('normaliza links de contato permitidos', () => {
    expect(buildTelUrl('(71) 99999-0000')).toBe('tel:+5571999990000');
    expect(buildWhatsAppUrl('(71) 99999-0000')).toBe('https://wa.me/5571999990000');
    expect(buildMailtoUrl('contato@example.com')).toBe('mailto:contato%40example.com');
  });

  it('WhatsApp: DDD 55 nacional nao vira numero internacional', () => {
    // Regressao onda 28 (Empresas B): startsWith('55') tratava
    // '(55) 99999-0000' como internacional e gerava wa.me sem DDD.
    expect(buildWhatsAppUrl('(55) 99999-0000')).toBe('https://wa.me/5555999990000');
    expect(buildWhatsAppUrl('(55) 3222-0000')).toBe('https://wa.me/555532220000');
    expect(buildWhatsAppUrl('+55 (71) 99999-0000')).toBe('https://wa.me/5571999990000');
    expect(buildWhatsAppUrl('0055 71 99999-0000')).toBe('https://wa.me/5571999990000');
    expect(buildWhatsAppUrl('0 71 99999-0000')).toBe('https://wa.me/5571999990000');
  });

  it('WhatsApp: forma com operadora nao vira wa.me morto', () => {
    // Regressao onda 30 (Empresas B): '0 21 71 99999-0000' (importacao/
    // claim) perdia so o tronco e virava wa.me/2171999990000, enquanto o
    // CTA "Ligar" do mesmo registro ja discava certo desde a onda 29.
    expect(buildWhatsAppUrl('0 21 71 99999-0000')).toBe('https://wa.me/5571999990000');
    expect(buildWhatsAppUrl('0 15 71 3222-0000')).toBe('https://wa.me/557132220000');
    expect(buildWhatsAppUrl('0 41 55 99999-0000')).toBe('https://wa.me/5555999990000');
  });

  it('WhatsApp: nao-geografico nao gera link morto', () => {
    expect(buildWhatsAppUrl('0800 123 4567')).toBeNull();
    expect(buildWhatsAppUrl('0300 123 4567')).toBeNull();
  });

  it('WhatsApp: numero curto demais nao gera link morto', () => {
    expect(buildWhatsAppUrl('99999-0000')).toBeNull();
    expect(buildWhatsAppUrl('123')).toBeNull();
    expect(buildWhatsAppUrl('')).toBeNull();
    expect(buildWhatsAppUrl(null)).toBeNull();
  });

  it('tel: internacional gravado nao vira DDD 55 + assinante invalido', () => {
    // Regressao onda 29 (Empresas B): buildTelUrl so tirava a pontuacao,
    // entao '+55 (71) 99999-0000' virava tel:5571999990000 (DDD 55 +
    // assinante de 11 digitos), chamada morta no CTA "Ligar".
    expect(buildTelUrl('+55 (71) 99999-0000')).toBe('tel:+5571999990000');
    expect(buildTelUrl('0055 71 99999-0000')).toBe('tel:+5571999990000');
    expect(buildTelUrl('0 71 99999-0000')).toBe('tel:+5571999990000');
    expect(buildTelUrl('0 21 71 99999-0000')).toBe('tel:+5571999990000');
    expect(buildTelUrl('(55) 99999-0000')).toBe('tel:+5555999990000');
    expect(buildTelUrl('(71) 3222-0000')).toBe('tel:+557132220000');
  });

  it('tel: emergencia e 0800 discam como estao, sem +55', () => {
    expect(buildTelUrl('192')).toBe('tel:192');
    expect(buildTelUrl('188')).toBe('tel:188');
    expect(buildTelUrl('1331')).toBe('tel:1331');
    expect(buildTelUrl('0800 123 4567')).toBe('tel:08001234567');
    expect(buildTelUrl('')).toBeNull();
    expect(buildTelUrl(null)).toBeNull();
  });

  it('monta mailto de compartilhamento sem interpolacao manual', () => {
    expect(buildMailtoShareUrl({ subject: 'Evento local', body: 'Confira o evento' })).toBe(
      'mailto:?subject=Evento+local&body=Confira+o+evento',
    );
  });

  it('rejeita email invalido', () => {
    expect(buildMailtoUrl('javascript:alert(1)')).toBeNull();
  });

  it('normaliza websites para HTTPS e bloqueia protocolos perigosos', () => {
    expect(buildWebsiteUrl('example.com/path')).toBe('https://example.com/path');
    expect(buildWebsiteUrl('http://example.com')).toBe('https://example.com/');
    expect(buildWebsiteUrl('javascript:alert(1)')).toBeNull();
    expect(buildWebsiteUrl('//example.com')).toBeNull();
  });

  it('normaliza redes sociais para dominios esperados', () => {
    expect(buildInstagramUrl('@achegue.se')).toBe('https://instagram.com/achegue.se');
    expect(buildFacebookUrl('https://www.facebook.com/acheguese')).toBe(
      'https://www.facebook.com/acheguese',
    );
    expect(buildLinkedInUrl('acheguese')).toBe('https://linkedin.com/in/acheguese');
  });

  it('bloqueia URL social em dominio falso', () => {
    expect(buildInstagramUrl('https://evil.example/acheguese')).toBeNull();
    expect(buildFacebookUrl('javascript:alert(1)')).toBeNull();
    expect(buildLinkedInUrl('//linkedin.com.evil.example/profile')).toBeNull();
  });
});
