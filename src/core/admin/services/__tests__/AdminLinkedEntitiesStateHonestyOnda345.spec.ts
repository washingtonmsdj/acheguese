import { describe, expect, it } from 'vitest';

import { buildLinkedEntities } from '../AdminProfileGovernanceUtils';

describe('onda345 admin-usuarios: entidades vinculadas sem estado inventado', () => {
  it('empresa sem status/verificado/premium provados nao afirma active/verificado/premium nem URL publica', () => {
    const [entity] = buildLinkedEntities({
      business: { id: 'b1', business_name: 'Loja', slug: 'loja', is_verified: 'false' },
    });
    expect(entity.status).toBe('unknown');
    expect(entity.verified).toBeNull();
    expect(entity.publicUrl).toBeNull();
    expect(entity.metadata).toEqual(['premium desconhecido', 'location_id desconhecido']);
  });

  it('empresa active provada mantem status, verificado e URL; premium/location so provados', () => {
    const [entity] = buildLinkedEntities({
      business: {
        id: 'b1',
        business_name: 'Loja',
        slug: 'loja',
        status: 'active',
        is_verified: true,
        is_premium: false,
        location_id: null,
      },
    });
    expect(entity.status).toBe('active');
    expect(entity.verified).toBe(true);
    expect(entity.publicUrl).toContain('loja');
    expect(entity.metadata).toEqual(['standard', 'sem location_id']);
  });

  it('empresa suspensa nao ganha URL publica mesmo com slug', () => {
    const [entity] = buildLinkedEntities({
      business: { id: 'b1', slug: 'loja', status: 'suspended', is_verified: false },
    });
    expect(entity.status).toBe('suspended');
    expect(entity.verified).toBe(false);
    expect(entity.publicUrl).toBeNull();
  });

  it('profissional sem campos provados nao afirma aceitando clientes nem presencial', () => {
    const [entity] = buildLinkedEntities({
      professional: { id: 'p1', professional_name: 'Ana', is_verified: 'true' },
    });
    expect(entity.status).toBe('unknown');
    expect(entity.verified).toBeNull();
    expect(entity.metadata).toEqual(['remoto desconhecido', 'location_id desconhecido']);
  });

  it('profissional pausado provado e remoto provado sao mantidos', () => {
    const [entity] = buildLinkedEntities({
      professional: {
        id: 'p1',
        is_accepting_clients: false,
        accepts_remote: true,
        is_verified: false,
        location_id: 'loc-1',
      },
    });
    expect(entity.status).toBe('paused');
    expect(entity.verified).toBe(false);
    expect(entity.metadata).toEqual(['aceita remoto', 'com location_id']);
  });

  it('motorista sem campos provados nao afirma offline/sem assinatura/indisponivel/verificado', () => {
    const [entity] = buildLinkedEntities({
      driver: { id: 'd1', is_verified: 'false', documents_verified: true },
    });
    expect(entity.status).toBe('unknown');
    // is_verified fora do contrato nao prova nada; documents_verified provado vale.
    expect(entity.verified).toBe(true);
    expect(entity.metadata).toEqual(['assinatura desconhecida', 'disponibilidade desconhecida']);
  });

  it('motorista offline provado mantem offline/sem assinatura/indisponivel', () => {
    const [entity] = buildLinkedEntities({
      driver: {
        id: 'd1',
        is_online: false,
        subscription_active: false,
        is_available: false,
        documents_verified: false,
      },
    });
    expect(entity.status).toBe('offline');
    expect(entity.verified).toBe(false);
    expect(entity.metadata).toEqual(['sem assinatura', 'indisponivel']);
  });
});
