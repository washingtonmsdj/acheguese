import { describe, expect, it } from 'vitest';
import {
  buildSafeILikePattern,
  buildSafeOrILikeFilter,
  sanitizeForILike,
} from '../sqlSanitization';

describe('sqlSanitization', () => {
  it('removes SQL wildcard and statement-control characters from ILIKE input', () => {
    expect(sanitizeForILike("%foo_' OR 1=1; --")).toBe('foo OR 1=1');
  });

  it('removes the PostgREST * wildcard alias, not only % and _', () => {
    // Onda 279: `*` é alias de `%` nos filtros like/ilike do
    // PostgREST. Sem removê-lo, buscar "*" virava "%%" (casa
    // tudo) e "p*daria" alargava a busca em todos os callers
    // do SSOT (empresas, gastronomia, perfis, admin, ...).
    expect(sanitizeForILike('p*daria')).toBe('pdaria');
    expect(sanitizeForILike('*')).toBe('');
    expect(sanitizeForILike('a*b%c_d')).toBe('abcd');
    expect(buildSafeILikePattern('*')).toBeNull();
    expect(buildSafeILikePattern('padaria*')).toBe('%p_d_r__%');
    expect(buildSafeOrILikeFilter(['title'], '*')).toBeNull();
    expect(buildSafeOrILikeFilter(['title'], 'feira*')).toBe(
      'title.ilike.%feira%,title.ilike.%f__r_%',
    );
  });

  it('removes PostgREST OR expression separators from ILIKE input', () => {
    expect(sanitizeForILike('pizza),id.eq.secret,(x')).toBe(
      'pizzaid.eq.secretx',
    );
  });

  it('builds a safe ILIKE pattern only when sanitized input remains', () => {
    // Letras acentuáveis viram `_`: casa com ou sem acento no banco.
    expect(buildSafeILikePattern('  bairro  ')).toBe('%b__rr_%');
    expect(buildSafeILikePattern(' ;-- ')).toBeNull();
  });

  it('matches accented text from an unaccented query and vice versa', () => {
    expect(buildSafeILikePattern('farmacia')).toBe('%f_rm____%');
    expect(buildSafeILikePattern('farmácia')).toBe('%f_rm____%');
    expect(buildSafeILikePattern('sao cristovao')).toBe('%s__ _r_st_v__%');
    // Termo curto fica literal: "sao" não vira "s__" casando tudo.
    expect(buildSafeILikePattern('sao')).toBe('%sao%');
    // Sem âncoras suficientes fica literal.
    expect(buildSafeILikePattern('açaí')).toBe('%açaí%');
  });

  it('removes the PostgREST `*` wildcard so wildcard-only terms are empty', () => {
    // `*` vira `%` no PostgREST: sem remover, '*' era "termo efetivo"
    // e a busca devolvia match-all paginado em vez de nenhum resultado.
    expect(sanitizeForILike('*')).toBe('');
    expect(sanitizeForILike('**')).toBe('');
    expect(sanitizeForILike(' * ')).toBe('');
    expect(sanitizeForILike('*a*')).toBe('a');
    expect(sanitizeForILike('a*b')).toBe('ab');
    // Ordem preservada: comentário de bloco sai antes da classe de wildcards.
    expect(sanitizeForILike('/*x*/')).toBe('x');
    expect(buildSafeILikePattern('*')).toBeNull();
    expect(buildSafeILikePattern('**')).toBeNull();
    expect(buildSafeILikePattern('*farmacia*')).toBe('%f_rm____%');
    expect(buildSafeOrILikeFilter(['title'], '*')).toBeNull();
    expect(buildSafeOrILikeFilter(['title'], '*a*')).toBe('title.ilike.%a%');
    // Multi-wildcard vira termo literal contíguo: sem `*` e sem `%`
    // interno além das bordas (custo de varredura normal).
    const pattern = buildSafeILikePattern('*a*a*a*');
    expect(pattern).toBe('%aaa%');
    expect(pattern).not.toContain('*');
  });

  it('builds Supabase OR ILIKE filters from sanitized input', () => {
    expect(buildSafeOrILikeFilter(['title', 'description'], ' feira% ')).toBe(
      'title.ilike.%feira%,title.ilike.%f__r_%,description.ilike.%feira%,description.ilike.%f__r_%',
    );
    expect(buildSafeOrILikeFilter(['title'], 'pizza),id.eq.secret')).toBe(
      'title.ilike.%pizzaid.eq.secret%,title.ilike.%p_zz__d._q.s__r_t%',
    );
  });
});
