import { describe, expect, it } from 'vitest';
import {
  birthProvenanceSources,
  buildMenuReadinessByBusiness,
  explicitCaptureSource,
  buildProvenanceCapturePayload,
  firstRealMenuReadiness,
  buildRecaptureQueue,
  isVerifiedProvenance,
  menuItemProvenanceVerdict,
  metadataWithFactProvenance,
  provenanceFromFactRows,
  parseProvenance,
  provenanceFromMetadata,
  provenanceVerdict,
  recordProvenanceSources,
  resolveVerifiedSeal,
} from '../dataProvenance';

const NOW = new Date('2026-12-12T12:00:00Z');

describe('dataProvenance', () => {
  it('sem fonte válida não verifica', () => {
    expect(provenanceVerdict(parseProvenance(null, NOW), NOW)).toBe('sem-fonte');
    expect(provenanceVerdict(parseProvenance({ sources: [] }, NOW), NOW)).toBe('sem-fonte');
    // http, credencial na URL, método inventado e data futura são recusados
    const bad = parseProvenance(
      {
        sources: [
          { url: 'http://exemplo.com', method: 'site-oficial', captured_at: '2026-12-01' },
          { url: 'https://user:pass@exemplo.com', method: 'site-oficial', captured_at: '2026-12-01' },
          { url: 'https://exemplo.com', method: 'chute', captured_at: '2026-12-01' },
          { url: 'https://exemplo.com', method: 'site-oficial', captured_at: '2027-01-01' },
        ],
      },
      NOW,
    );
    expect(bad.sources).toHaveLength(0);
    expect(isVerifiedProvenance(bad, NOW)).toBe(false);
  });

  it('uma fonte recente é fonte-unica, não fecha verificado', () => {
    const p = parseProvenance(
      { sources: [{ url: 'https://instagram.com/loja', method: 'instagram-oficial', captured_at: '2026-12-10' }] },
      NOW,
    );
    expect(provenanceVerdict(p, NOW)).toBe('fonte-unica');
  });

  it('duas fontes do mesmo host não contam como independentes', () => {
    const p = parseProvenance(
      {
        sources: [
          { url: 'https://instagram.com/loja', method: 'instagram-oficial', captured_at: '2026-12-10' },
          { url: 'https://instagram.com/loja/menu', method: 'instagram-oficial', captured_at: '2026-12-11' },
        ],
      },
      NOW,
    );
    expect(provenanceVerdict(p, NOW)).toBe('fonte-unica');
  });

  it('www/apex e subdomínios do mesmo domínio não são fontes independentes', () => {
    const verdict = (urls: string[]) =>
      provenanceVerdict(
        parseProvenance(
          {
            sources: urls.map((url) => ({
              url,
              method: url.includes('instagram.com')
                ? 'instagram-oficial'
                : url.includes('google.com')
                  ? 'google-maps'
                  : 'site-oficial',
              captured_at: '2026-12-10',
            })),
          },
          NOW,
        ),
        NOW,
      );
    // Mesma fonte com roupa diferente: não fecha a regra das 2 fontes.
    expect(verdict(['https://loja.com.br', 'https://www.loja.com.br/cardapio'])).toBe('fonte-unica');
    expect(verdict(['https://maps.google.com/?cid=1', 'https://www.google.com/maps?cid=1'])).toBe('fonte-unica');
    expect(verdict(['https://blog.loja.com', 'https://cardapio.loja.com'])).toBe('fonte-unica');
    expect(verdict(['https://instagram.com/loja', 'https://www.instagram.com/loja'])).toBe('fonte-unica');
    // Domínios registráveis distintos seguem independentes.
    expect(verdict(['https://www.loja.com.br', 'https://instagram.com/loja'])).toBe('verificado');
    expect(verdict(['https://loja.com.br', 'https://outra.com.br'])).toBe('verificado');
  });

  it('duas fontes independentes recentes verificam', () => {
    const p = parseProvenance(
      {
        sources: [
          { url: 'https://instagram.com/loja', method: 'instagram-oficial', captured_at: '2026-12-10' },
          { url: 'https://maps.google.com/?cid=1', method: 'google-maps', captured_at: '2026-11-20' },
        ],
      },
      NOW,
    );
    expect(provenanceVerdict(p, NOW)).toBe('verificado');
    expect(isVerifiedProvenance(p, NOW)).toBe(true);
  });

  it('dono confirmou verifica sozinho', () => {
    const p = parseProvenance(
      { sources: [{ url: 'https://loja.exemplo.com/cardapio', method: 'dono-confirmou', captured_at: '2026-12-01' }] },
      NOW,
    );
    expect(provenanceVerdict(p, NOW)).toBe('verificado');
  });

  it('fonte velha desatualiza mesmo com duas fontes', () => {
    const p = parseProvenance(
      {
        sources: [
          { url: 'https://instagram.com/loja', method: 'instagram-oficial', captured_at: '2025-01-10' },
          { url: 'https://maps.google.com/?cid=1', method: 'google-maps', captured_at: '2025-02-01' },
        ],
      },
      NOW,
    );
    expect(provenanceVerdict(p, NOW)).toBe('desatualizado');
  });

  it('lê proveniência de metadata.provenance e ignora lixo', () => {
    const meta = {
      provenance: {
        sources: [
          { url: 'https://loja.exemplo.com', method: 'dono-confirmou', captured_at: '2026-12-01' },
        ],
      },
    };
    expect(provenanceFromMetadata(meta, NOW).sources).toHaveLength(1);
    expect(provenanceFromMetadata(null, NOW).sources).toHaveLength(0);
    expect(provenanceFromMetadata({ provenance: 'sim' }, NOW).sources).toHaveLength(0);
  });

  it('selo: proveniência registrada governa e derruba is_verified fraco', () => {
    const fonteUnica = {
      provenance: {
        sources: [
          { url: 'https://instagram.com/loja', method: 'instagram-oficial', captured_at: '2026-12-10' },
        ],
      },
    };
    const seal = resolveVerifiedSeal({ isVerified: true, metadata: fonteUnica, now: NOW });
    expect(seal).toEqual({ showSeal: false, verdict: 'fonte-unica', legacy: false });
  });

  it('selo: duas fontes recentes sustentam mesmo sem is_verified', () => {
    const meta = {
      provenance: {
        sources: [
          { url: 'https://instagram.com/loja', method: 'instagram-oficial', captured_at: '2026-12-10' },
          { url: 'https://maps.google.com/?cid=1', method: 'google-maps', captured_at: '2026-12-01' },
        ],
      },
    };
    expect(resolveVerifiedSeal({ isVerified: false, metadata: meta, now: NOW }).showSeal).toBe(true);
  });

  it('selo: legado sem proveniência mantém is_verified e marca recaptura', () => {
    expect(resolveVerifiedSeal({ isVerified: true, metadata: null, now: NOW })).toEqual({
      showSeal: true,
      verdict: 'sem-fonte',
      legacy: true,
    });
    expect(resolveVerifiedSeal({ isVerified: false, metadata: {}, now: NOW }).showSeal).toBe(false);
    // Ausencia de registro segue legado: sources vazio e provenance null.
    expect(resolveVerifiedSeal({ isVerified: true, metadata: { provenance: { sources: [] } }, now: NOW }).legacy).toBe(true);
    expect(resolveVerifiedSeal({ isVerified: true, metadata: { provenance: null }, now: NOW }).legacy).toBe(true);
  });

  it('selo: proveniencia registrada toda invalida nao volta pro legado', () => {
    const invalidas = [
      { provenance: { sources: [{ url: 'https://instagram.com/loja', method: 'site-oficial', captured_at: '2026-12-10' }] } },
      { provenance: { sources: [{ url: 'https://loja.example', method: 'site-oficial', captured_at: '2027-01-01' }] } },
      { provenance: { sources: [{ url: 'http://loja.example', method: 'site-oficial', captured_at: '2026-12-10' }] } },
      { provenance: { sources: ['lixo'] } },
      { provenance: 'lixo' },
    ];
    for (const metadata of invalidas) {
      expect(resolveVerifiedSeal({ isVerified: true, metadata, now: NOW })).toEqual({
        showSeal: false,
        verdict: 'sem-fonte',
        legacy: false,
      });
    }
  });

  it('item de cardápio: preço confirmado só com dono ou 2 fontes', () => {
    expect(menuItemProvenanceVerdict(null, NOW)).toBe('sem-fonte');
    const dono = {
      provenance: {
        sources: [
          { url: 'https://loja.exemplo.com/cardapio', method: 'dono-confirmou', captured_at: '2026-12-01' },
        ],
      },
    };
    expect(menuItemProvenanceVerdict(dono, NOW)).toBe('verificado');
  });

  it('captação grava fonte válida, preserva metadata e recusa inválida', () => {
    const meta = recordProvenanceSources(
      { tags: ['pizza'] },
      {
        sources: [
          { url: 'https://instagram.com/loja', method: 'instagram-oficial', captured_at: '2026-12-10' },
          { url: 'http://inseguro.example', method: 'site-oficial', captured_at: '2026-12-10' },
        ],
      },
      NOW,
    );
    expect(meta.tags).toEqual(['pizza']);
    expect(provenanceFromMetadata(meta, NOW).sources).toHaveLength(1);
    expect(provenanceVerdict(provenanceFromMetadata(meta, NOW), NOW)).toBe('fonte-unica');
  });

  it('captação funde segunda fonte e dedupe mantém captura mais recente', () => {
    const first = recordProvenanceSources(
      null,
      [{ url: 'https://instagram.com/loja', method: 'instagram-oficial', captured_at: '2026-12-01' }],
      NOW,
    );
    const second = recordProvenanceSources(
      first,
      [
        { url: 'https://instagram.com/loja', method: 'instagram-oficial', captured_at: '2026-12-10' },
        { url: 'https://maps.google.com/?cid=1', method: 'google-maps', captured_at: '2026-12-09' },
      ],
      NOW,
    );
    const sources = provenanceFromMetadata(second, NOW).sources;
    expect(sources).toHaveLength(2);
    expect(sources[0].captured_at).toBe('2026-12-10');
    expect(provenanceVerdict(provenanceFromMetadata(second, NOW), NOW)).toBe('verificado');
    // original não muta
    expect(provenanceFromMetadata(first, NOW).sources).toHaveLength(1);
  });

  it('fila de recaptura: legado com selo primeiro, verificado fora', () => {
    const queue = buildRecaptureQueue(
      [
        { id: 'ok', isVerified: true, metadata: { provenance: { sources: [
          { url: 'https://loja.example', method: 'dono-confirmou', captured_at: '2026-12-01' },
        ] } } },
        { id: 'sem-selo', isVerified: false, metadata: null },
        { id: 'fonte-unica', metadata: { provenance: { sources: [
          { url: 'https://instagram.com/loja', method: 'instagram-oficial', captured_at: '2026-12-10' },
        ] } } },
        { id: 'velho', metadata: { provenance: { sources: [
          { url: 'https://instagram.com/loja', method: 'instagram-oficial', captured_at: '2025-01-01' },
        ] } } },
        { id: 'legado', name: 'Loja Antiga', isVerified: true, metadata: null, updatedAt: '2025-06-01' },
      ],
      NOW,
    );
    expect(queue.map((e) => e.id)).toEqual(['legado', 'velho', 'fonte-unica', 'sem-selo']);
    expect(queue[0]).toMatchObject({ legacy: true, priority: 0, verdict: 'sem-fonte' });
    expect(queue[1].sourceAgeDays).toBeGreaterThan(180);
  });

  it('fato canonico: instituicao declarou verifica, disputado nao sustenta', () => {
    const rows = [
      { field_code: 'business.name', source_kind: 'institution_declared', source_url: 'https://loja.example', observed_at: '2026-12-01', verification_state: 'verified' },
      { field_code: 'business.address', source_kind: 'third_party_directory', source_url: 'https://diretorio.example/loja', observed_at: '2026-12-02', verification_state: 'disputed' },
      { field_code: 'business.phone', source_kind: 'official_publication', source_url: 'http://inseguro.example', observed_at: '2026-12-02', verification_state: 'observed' },
    ];
    const provenance = provenanceFromFactRows(rows, NOW);
    expect(provenance.sources).toHaveLength(1);
    expect(provenanceVerdict(provenance, NOW)).toBe('verificado');
    expect(provenanceFromFactRows(null, NOW).sources).toHaveLength(0);
    expect(provenanceFromFactRows([{ source_kind: 'inventado', source_url: 'https://x.example', observed_at: '2026-12-01' }], NOW).sources).toHaveLength(0);
  });

  it('fila: fato canonico tira legado da fila, fonte unica de fato entra', () => {
    const queue = buildRecaptureQueue(
      [
        { id: 'fato-ok', isVerified: true, metadata: metadataWithFactProvenance(null, [
          { source_kind: 'official_publication', source_url: 'https://prefeitura.example/loja', observed_at: '2026-12-01', verification_state: 'verified' },
          { source_kind: 'third_party_directory', source_url: 'https://diretorio.example/loja', observed_at: '2026-12-03', verification_state: 'observed' },
        ], NOW) },
        { id: 'fato-unico', isVerified: true, metadata: metadataWithFactProvenance({ outra: 1 }, [
          { source_kind: 'third_party_directory', source_url: 'https://diretorio.example/loja', observed_at: '2026-12-03', verification_state: 'observed' },
        ], NOW) },
      ],
      NOW,
    );
    expect(queue.map((e) => e.id)).toEqual(['fato-unico']);
    expect(queue[0]).toMatchObject({ verdict: 'fonte-unica', legacy: false, priority: 2 });
  });

  it('payload de captura: mapeia source_kind, recusa invalida, dedupe', () => {
    const payload = buildProvenanceCapturePayload(
      [
        { url: 'https://instagram.com/loja', method: 'instagram-oficial', captured_at: '2026-12-10' },
        { url: 'https://instagram.com/loja', method: 'instagram-oficial', captured_at: '2026-12-11' },
        { url: 'https://loja.example', method: 'dono-confirmou', captured_at: '2026-12-11' },
        { url: 'http://inseguro.example', method: 'site-oficial', captured_at: '2026-12-11' },
        { url: 'https://maps.google.com/?cid=9', method: 'google-maps', captured_at: '2027-01-01' },
      ],
      NOW,
    );
    expect(payload).toHaveLength(2);
    expect(payload.find((x) => x.method === 'instagram-oficial')).toMatchObject({
      source_kind: 'official_publication',
      captured_at: '2026-12-11',
    });
    expect(payload.find((x) => x.method === 'dono-confirmou')?.source_kind).toBe(
      'institution_declared',
    );
    expect(buildProvenanceCapturePayload(null, NOW)).toEqual([]);
    expect(buildProvenanceCapturePayload([{ url: 'x' }], NOW)).toEqual([]);
  });

  it('nascimento: link oficial declarado vira fonte do dono, lixo nao', () => {
    const sources = birthProvenanceSources(
      {
        website: 'https://loja.example/cardapio',
        instagram: '@loja.oficial',
        facebook: 'https://evilfacebook.com/loja',
      },
      NOW,
    );
    expect(sources.map((x) => x.url).sort()).toEqual([
      'https://loja.example/cardapio',
      'https://www.instagram.com/loja.oficial/',
    ]);
    expect(sources.every((x) => x.method === 'dono-confirmou')).toBe(true);
    expect(provenanceVerdict({ sources }, NOW)).toBe('verificado');
    expect(birthProvenanceSources({ website: 'http://loja.example' }, NOW)).toEqual([]);
    // Plataforma no campo website nao vira dono-confirmou: canal de
    // terceiro so entra pelo campo dedicado validado (instagram/facebook).
    expect(birthProvenanceSources({ website: 'https://instagram.com/loja' }, NOW)).toEqual([]);
    expect(birthProvenanceSources({ website: 'https://www.facebook.com/loja' }, NOW)).toEqual([]);
    expect(birthProvenanceSources({ website: 'https://wa.me/5571999999999' }, NOW)).toEqual([]);
    expect(birthProvenanceSources({ website: 'https://www.google.com/maps/place/Loja' }, NOW)).toEqual([]);
    expect(birthProvenanceSources({ website: 'https://linktr.ee/loja' }, NOW)).toEqual([]);
    // Mas o mesmo Instagram pelo campo dedicado continua valendo.
    expect(
      birthProvenanceSources({ website: 'https://instagram.com/loja', instagram: '@loja' }, NOW),
    ).toHaveLength(1);
    expect(birthProvenanceSources({ instagram: 'handle com espaco' }, NOW)).toEqual([]);
    expect(birthProvenanceSources({}, NOW)).toEqual([]);
  });

  it('primeiro cardapio real: so item disponivel com preco confirmado conta', () => {
    const dono = { sources: [{ url: 'https://loja.example', method: 'dono-confirmou' as const, captured_at: '2026-12-10' }] };
    const unica = { sources: [{ url: 'https://maps.google.com/?cid=9', method: 'google-maps' as const, captured_at: '2026-12-10' }] };
    expect(firstRealMenuReadiness([], NOW)).toMatchObject({ ready: false, availableItems: 0 });
    expect(firstRealMenuReadiness([{ is_available: true, metadata: { provenance: unica } }], NOW))
      .toMatchObject({ ready: false, verifiedItems: 0 });
    expect(firstRealMenuReadiness([{ is_available: false, provenance: dono }], NOW))
      .toMatchObject({ ready: false, availableItems: 0 });
    const ready = firstRealMenuReadiness(
      [{ is_available: true, metadata: { provenance: dono } }, { is_available: true }],
      NOW,
    );
    expect(ready).toMatchObject({ ready: true, availableItems: 2, verifiedItems: 1, blockers: [] });
  });

  it('fonte explicita da tela: vazio opcional, invalida recusa em PT, dono-confirmou nao se digita', () => {
    expect(explicitCaptureSource({ url: '  ', method: 'site-oficial' }, NOW))
      .toEqual({ source: null, error: null });
    expect(explicitCaptureSource({ url: 'http://loja.example', method: 'site-oficial' }, NOW).error)
      .toContain('https');
    expect(explicitCaptureSource({ url: 'https://user:pass@loja.example', method: 'site-oficial' }, NOW).source)
      .toBeNull();
    expect(explicitCaptureSource({ url: 'https://loja.example', method: 'dono-confirmou' }, NOW).error)
      .toContain('como a fonte foi capturada');
    expect(explicitCaptureSource({ url: 'https://loja.example', method: 'chute' }, NOW).source).toBeNull();
    const ok = explicitCaptureSource({ url: ' https://maps.google.com/?cid=9 ', method: 'google-maps' }, NOW);
    expect(ok.error).toBeNull();
    expect(ok.source).toMatchObject({ url: 'https://maps.google.com/?cid=9', method: 'google-maps' });
    // fonte explicita sozinha nao fecha verificado: falta a segunda ou o dono
    expect(provenanceVerdict({ sources: [ok.source!] }, NOW)).toBe('fonte-unica');
  });

  it('gate por restaurante: pronto primeiro, repetida funde, sem id fora', () => {
    const dono = { sources: [{ url: 'https://loja.example', method: 'dono-confirmou' as const, captured_at: '2026-12-10' }] };
    const entries = buildMenuReadinessByBusiness([
      { businessId: 'b2', businessName: 'Sem fonte', items: [{ is_available: true }, { is_available: true }] },
      { businessId: 'b1', businessName: 'Pronta', items: [{ is_available: true, metadata: { provenance: dono } }] },
      { businessId: 'b2', items: [{ is_available: true }] },
      { businessId: '', items: [{ is_available: true, metadata: { provenance: dono } }] },
      { businessId: 'b3', businessName: 'Vazia', items: [] },
    ], NOW);
    expect(entries.map((e) => e.businessId)).toEqual(['b1', 'b2', 'b3']);
    expect(entries[0]).toMatchObject({ ready: true, businessName: 'Pronta' });
    expect(entries[1]).toMatchObject({ ready: false, availableItems: 3, verifiedItems: 0 });
    expect(entries[1].blockers[0]).toContain('preço confirmado');
    expect(entries[2].blockers[0]).toContain('Nenhum item disponível');
  });

  it('gate expoe item candidato pra registrar fonte: fonte unica primeiro, confirmado e indisponivel fora', () => {
    const unica = { sources: [{ url: 'https://maps.google.com/?cid=9', method: 'google-maps' as const, captured_at: '2026-12-10' }] };
    const dono = { sources: [{ url: 'https://loja.example', method: 'dono-confirmou' as const, captured_at: '2026-12-10' }] };
    const velha = { sources: [{ url: 'https://loja.example/cardapio', method: 'site-oficial' as const, captured_at: '2025-01-01' }] };
    const [entry] = buildMenuReadinessByBusiness([
      {
        businessId: 'b1',
        businessName: 'Perto',
        items: [
          { id: 'sem', name: 'Sem fonte', is_available: true },
          { id: 'confirmado', name: 'Confirmado', is_available: true, metadata: { provenance: dono } },
          { id: 'unica', name: 'Fonte unica', is_available: true, metadata: { provenance: unica } },
          { id: 'velho', name: 'Velho', is_available: true, metadata: { provenance: velha } },
          { id: 'fora', name: 'Indisponivel', is_available: false },
          { name: 'Sem id', is_available: true },
        ],
      },
    ], NOW);
    expect(entry.ready).toBe(true);
    expect(entry.candidateItems).toEqual([
      { id: 'unica', name: 'Fonte unica', verdict: 'fonte-unica', sourceCount: 1 },
      { id: 'velho', name: 'Velho', verdict: 'desatualizado', sourceCount: 1 },
      { id: 'sem', name: 'Sem fonte', verdict: 'sem-fonte', sourceCount: 0 },
    ]);
  });

  it('coerencia metodo x host: rotulo mentiroso nao vira fonte', () => {
    // Instagram declarado "site oficial" (e vice-versa) era aceito.
    expect(
      explicitCaptureSource({ url: 'https://instagram.com/loja', method: 'site-oficial' }, NOW).source,
    ).toBeNull();
    expect(
      explicitCaptureSource({ url: 'https://www.facebook.com/loja', method: 'site-oficial' }, NOW).error,
    ).toContain('coerente');
    expect(
      explicitCaptureSource({ url: 'https://loja.example', method: 'instagram-oficial' }, NOW).source,
    ).toBeNull();
    expect(
      explicitCaptureSource({ url: 'https://loja.example/mapa', method: 'google-maps' }, NOW).source,
    ).toBeNull();
    expect(
      explicitCaptureSource({ url: 'https://www.google.com/search?q=loja', method: 'google-maps' }, NOW).source,
    ).toBeNull();
    // Coerentes passam: site proprio, Instagram, Maps (host, caminho e curto).
    expect(
      explicitCaptureSource({ url: 'https://loja.example', method: 'site-oficial' }, NOW).source,
    ).not.toBeNull();
    expect(
      explicitCaptureSource({ url: 'https://www.instagram.com/loja/', method: 'instagram-oficial' }, NOW).source,
    ).not.toBeNull();
    expect(
      explicitCaptureSource({ url: 'https://www.google.com/maps/place/Loja', method: 'google-maps' }, NOW).source,
    ).not.toBeNull();
    expect(
      explicitCaptureSource({ url: 'https://maps.app.goo.gl/abc123', method: 'google-maps' }, NOW).source,
    ).not.toBeNull();
    // A barreira vale pra qualquer entrada, nao so pra tela.
    const parsed = parseProvenance(
      { sources: [{ url: 'https://instagram.com/loja', method: 'site-oficial', captured_at: '2026-12-10' }] },
      NOW,
    );
    expect(parsed.sources).toHaveLength(0);
  });

  it('host privado/local nao vira fonte nem conta independencia', () => {
    // Fonte precisa ser pagina publica: loopback, localhost, IP de LAN,
    // nome sem dominio e IP literal nao provam nada sobre o negocio —
    // e dois hosts locais "diferentes" fechavam verificado sem nenhuma
    // evidencia publica.
    const privadas = [
      'https://127.0.0.1/cardapio',
      'https://localhost/cardapio',
      'https://app.localhost/cardapio',
      'https://192.168.0.10/cardapio',
      'https://10.0.0.5/cardapio',
      'https://172.16.0.9/cardapio',
      'https://[::1]/cardapio',
      'https://intranet/cardapio',
      'https://nas.local/cardapio',
      'https://8.8.8.8/cardapio',
    ];
    for (const url of privadas) {
      const parsed = parseProvenance(
        { sources: [{ url, method: 'outro', captured_at: '2026-12-10' }] },
        NOW,
      );
      expect(parsed.sources, url).toHaveLength(0);
    }
    const duasLocais = parseProvenance(
      {
        sources: [
          { url: 'https://127.0.0.1/a', method: 'outro', captured_at: '2026-12-10' },
          { url: 'https://192.168.0.10/b', method: 'outro', captured_at: '2026-12-10' },
        ],
      },
      NOW,
    );
    expect(duasLocais.sources).toHaveLength(0);
    expect(provenanceVerdict(duasLocais, NOW)).toBe('sem-fonte');
    // Nascimento com site local nao vira confirmacao do dono.
    expect(birthProvenanceSources({ website: 'https://localhost:5173/loja' }, NOW)).toHaveLength(0);
    // Tela de captura recusa com a mensagem de URL publica.
    expect(
      explicitCaptureSource({ url: 'https://192.168.0.10/cardapio', method: 'outro' }, NOW).source,
    ).toBeNull();
    // Host publico comum segue valendo.
    const publica = parseProvenance(
      { sources: [{ url: 'https://cardapio.loja.com.br/ver', method: 'outro', captured_at: '2026-12-10' }] },
      NOW,
    );
    expect(publica.sources).toHaveLength(1);
  });

  it('identidade da fonte e a pagina: fragmento e porta padrao nao multiplicam fonte', () => {
    // Fragmento nunca sai do navegador: #precos e #contato sao a MESMA
    // pagina. Guardar as variantes como fontes distintas ocupava o
    // teto de 10 e podia expulsar fonte distinta de verdade.
    const comFragmento = parseProvenance(
      { sources: [{ url: 'https://loja.example/cardapio#precos', method: 'site-oficial', captured_at: '2026-12-10' }] },
      NOW,
    );
    expect(comFragmento.sources).toHaveLength(1);
    expect(comFragmento.sources[0].url).toBe('https://loja.example/cardapio');
    // Porta padrao explicita e a mesma pagina sem porta.
    const comPortaPadrao = parseProvenance(
      { sources: [{ url: 'https://loja.example:443/cardapio', method: 'site-oficial', captured_at: '2026-12-10' }] },
      NOW,
    );
    expect(comPortaPadrao.sources[0].url).toBe('https://loja.example/cardapio');
    // Query vai ao servidor e pode mudar a pagina: fica na identidade.
    const comQuery = parseProvenance(
      { sources: [{ url: 'https://loja.example/cardapio?lang=pt#precos', method: 'site-oficial', captured_at: '2026-12-10' }] },
      NOW,
    );
    expect(comQuery.sources[0].url).toBe('https://loja.example/cardapio?lang=pt');
    // Porta nao padrao: pagina publica naquele host continua fonte,
    // com a porta na identidade (decisao travada nesta onda).
    const comPortaAlta = parseProvenance(
      { sources: [{ url: 'https://loja.example:8443/cardapio', method: 'site-oficial', captured_at: '2026-12-10' }] },
      NOW,
    );
    expect(comPortaAlta.sources).toHaveLength(1);
    expect(comPortaAlta.sources[0].url).toBe('https://loja.example:8443/cardapio');
    // Dedupe: variantes da mesma pagina sao UMA fonte (a mais recente).
    const fundido = recordProvenanceSources(
      null,
      [
        { url: 'https://loja.example/cardapio#precos', method: 'site-oficial', captured_at: '2026-12-01' },
        { url: 'https://loja.example/cardapio#contato', method: 'site-oficial', captured_at: '2026-12-05' },
        { url: 'https://loja.example:443/cardapio', method: 'site-oficial', captured_at: '2026-12-10' },
      ],
      NOW,
    );
    const fontes = provenanceFromMetadata(fundido, NOW).sources;
    expect(fontes).toHaveLength(1);
    expect(fontes[0]).toMatchObject({ url: 'https://loja.example/cardapio', captured_at: '2026-12-10' });
    // E as variantes nao expulsam fonte distinta do teto de 10.
    const comDistinta = recordProvenanceSources(
      { provenance: { sources: [{ url: 'https://instagram.com/loja', method: 'instagram-oficial', captured_at: '2026-11-01' }] } },
      Array.from({ length: 10 }, (_, i) => ({
        url: `https://loja.example/cardapio#secao-${i}`,
        method: 'site-oficial',
        captured_at: '2026-12-10',
      })),
      NOW,
    );
    expect(provenanceFromMetadata(comDistinta, NOW).sources).toHaveLength(2);
  });

  it('fato canonico sem verification_state nao sustenta selo', () => {
    const semEstado = provenanceFromFactRows(
      [{ source_kind: 'institution_declared', source_url: 'https://loja.example', observed_at: '2026-12-01' }],
      NOW,
    );
    expect(semEstado.sources).toHaveLength(0);
    expect(provenanceVerdict(semEstado, NOW)).toBe('sem-fonte');
    const nulo = provenanceFromFactRows(
      [{ source_kind: 'institution_declared', source_url: 'https://loja.example', observed_at: '2026-12-01', verification_state: null }],
      NOW,
    );
    expect(nulo.sources).toHaveLength(0);
    // Publicacao oficial no Instagram continua valendo, com rotulo certo.
    const insta = provenanceFromFactRows(
      [{ source_kind: 'official_publication', source_url: 'https://instagram.com/loja', observed_at: '2026-12-01', verification_state: 'verified' }],
      NOW,
    );
    expect(insta.sources).toHaveLength(1);
    expect(insta.sources[0].method).toBe('instagram-oficial');
  });

  it('forma da fonte e a mesma nas duas pontas: o que o servidor recusa o app nem grava', () => {
    // Host com underscore: o parser do navegador aceita e a forma
    // canonica mantem o `_`, mas underscore nao e caractere de
    // hostname DNS e a regex de forma do servidor recusa — a tela
    // aprovava, o payload montava e a RPC derrubava a captura
    // inteira com erro cru. O app passa a julgar a forma canonica
    // pelo mesmo contrato e recusa na origem.
    const underscore = parseProvenance(
      { sources: [{ url: 'https://minha_loja.example/cardapio', method: 'site-oficial', captured_at: '2026-12-10' }] },
      NOW,
    );
    expect(underscore.sources).toHaveLength(0);
    expect(
      buildProvenanceCapturePayload(
        [{ url: 'https://minha_loja.example/cardapio', method: 'site-oficial', captured_at: '2026-12-10' }],
        NOW,
      ),
    ).toHaveLength(0);
    const explicita = explicitCaptureSource(
      { url: 'https://minha_loja.example/cardapio', method: 'site-oficial' },
      NOW,
    );
    expect(explicita.source).toBeNull();
    expect(explicita.error).toContain('Fonte invalida');
    // Ponto final no host e o mesmo host sem ponto (raiz do DNS):
    // sem unificar a identidade, a mesma pagina ocupava duas vagas
    // do teto como se fossem paginas distintas.
    const comPonto = parseProvenance(
      { sources: [{ url: 'https://loja.example./cardapio', method: 'site-oficial', captured_at: '2026-12-10' }] },
      NOW,
    );
    expect(comPonto.sources).toHaveLength(1);
    expect(comPonto.sources[0].url).toBe('https://loja.example/cardapio');
    const fundido = recordProvenanceSources(
      null,
      [
        { url: 'https://loja.example./cardapio', method: 'site-oficial', captured_at: '2026-12-01' },
        { url: 'https://loja.example/cardapio', method: 'site-oficial', captured_at: '2026-12-10' },
      ],
      NOW,
    );
    const fontes = provenanceFromMetadata(fundido, NOW).sources;
    expect(fontes).toHaveLength(1);
    expect(fontes[0].captured_at).toBe('2026-12-10');
    // Porta acima de 65535 nao existe: o parser recusa aqui e o
    // servidor passa a recusar com o mesmo contrato (onda 16).
    const portaImpossivel = parseProvenance(
      { sources: [{ url: 'https://loja.example:99999/cardapio', method: 'site-oficial', captured_at: '2026-12-10' }] },
      NOW,
    );
    expect(portaImpossivel.sources).toHaveLength(0);
    // Concordancia auditada e travada: porta 0 passa nas DUAS
    // pontas (parser e regex concordam) — sem regra nova inventada.
    const portaZero = parseProvenance(
      { sources: [{ url: 'https://loja.example:0/cardapio', method: 'site-oficial', captured_at: '2026-12-10' }] },
      NOW,
    );
    expect(portaZero.sources).toHaveLength(1);
  });
});
