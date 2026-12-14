import { describe, expect, it } from 'vitest';
import {
  classifyAddressOrphan,
  summarizeAddressOrphanReport,
  type AddressOrphanFacts,
  type AddressReferenceCounts,
} from './addressOrphanClassifier';

const NOW = new Date('2026-12-14T00:00:00Z');

function refs(
  overrides: Partial<AddressReferenceCounts> = {},
): AddressReferenceCounts {
  return {
    userResidences: 0,
    businessData: 0,
    professionalData: 0,
    touristPoints: 0,
    publicBusinessSearch: 0,
    rideRequestsPickup: 0,
    rideRequestsDropoff: 0,
    businessOperationReceipts: 0,
    ...overrides,
  };
}

function facts(
  overrides: Partial<AddressOrphanFacts> = {},
): AddressOrphanFacts {
  return {
    addressId: 'addr-1',
    ownerUserId: null,
    isVerified: false,
    verificationStatus: 'pending',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    references: refs(),
    ...overrides,
  };
}

describe('classifyAddressOrphan (#649 órfãos legados)', () => {
  it('referência real de qualquer fonte impede candidato', () => {
    for (const key of Object.keys(refs()) as (keyof AddressReferenceCounts)[]) {
      const result = classifyAddressOrphan(
        facts({ references: refs({ [key]: 1 }) }),
        NOW,
      );
      expect(result.category).toBe('referenced');
      expect(result.action).toBe('none');
      expect(result.totalReferences).toBe(1);
    }
  });

  it('referências de donos distintos = compartilhado, nunca candidato', () => {
    const result = classifyAddressOrphan(
      facts({
        references: refs({ businessData: 2 }),
        referenceOwnerIds: ['user-a', 'user-b'],
      }),
      NOW,
    );
    expect(result.category).toBe('shared-referenced');
    expect(result.action).toBe('none');
  });

  it('sem referência mas com proprietário = revisar com o dono', () => {
    const result = classifyAddressOrphan(
      facts({ ownerUserId: 'user-a' }),
      NOW,
    );
    expect(result.category).toBe('owner-held-unreferenced');
    expect(result.action).toBe('review-owner');
  });

  it('verificado sem referência = revisar catálogo, não órfão', () => {
    expect(
      classifyAddressOrphan(facts({ isVerified: true }), NOW).category,
    ).toBe('verified-unreferenced');
    expect(
      classifyAddressOrphan(
        facts({ verificationStatus: 'verified' }),
        NOW,
      ).action,
    ).toBe('review-catalog');
  });

  it('zero referências + sem dono + não verificado = candidato só para auditoria', () => {
    const result = classifyAddressOrphan(facts(), NOW);
    expect(result.category).toBe('orphan-candidate');
    expect(result.action).toBe('audit-before-any-deletion');
    expect(result.reasons.join(' ')).toContain('nenhuma deleção é autorizada');
  });

  it('idade nunca decide: endereço novo também é candidato, velho referenciado não é', () => {
    const fresh = classifyAddressOrphan(
      facts({ createdAt: '2026-12-13T00:00:00Z' }),
      NOW,
    );
    expect(fresh.category).toBe('orphan-candidate');
    expect(fresh.ageDays).toBe(1);

    const old = classifyAddressOrphan(
      facts({
        createdAt: '2020-01-01T00:00:00Z',
        references: refs({ userResidences: 1 }),
      }),
      NOW,
    );
    expect(old.category).toBe('referenced');
  });

  it('data inválida não quebra nem vira critério', () => {
    const result = classifyAddressOrphan(
      facts({ createdAt: 'não-é-data' }),
      NOW,
    );
    expect(result.ageDays).toBeNull();
    expect(result.category).toBe('orphan-candidate');
  });

  it('resumo conta categorias e lista só candidatos', () => {
    const summary = summarizeAddressOrphanReport([
      classifyAddressOrphan(facts({ addressId: 'a' }), NOW),
      classifyAddressOrphan(
        facts({ addressId: 'b', ownerUserId: 'user-a' }),
        NOW,
      ),
      classifyAddressOrphan(
        facts({ addressId: 'c', references: refs({ businessData: 1 }) }),
        NOW,
      ),
    ]);
    expect(summary.total).toBe(3);
    expect(summary.byCategory['orphan-candidate']).toBe(1);
    expect(summary.byCategory['owner-held-unreferenced']).toBe(1);
    expect(summary.byCategory.referenced).toBe(1);
    expect(summary.orphanCandidateIds).toEqual(['a']);
  });
});
