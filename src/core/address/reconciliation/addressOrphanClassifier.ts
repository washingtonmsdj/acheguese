/**
 * Classificador puro de órfãos legados de Address (issue #649).
 *
 * A migração transacional 20261113080000 impede órfãos NOVOS do fluxo
 * Business, mas não reconcilia Address criado pelo fluxo antigo (browser
 * escrevia Address antes do Business; resposta perdida = linha sem
 * referência). Este módulo só CLASSIFICA para relatório read-only:
 * nenhuma categoria autoriza deleção automática, TTL ou mutação.
 * Deleção futura exige, fora daqui: zero referências reais confirmadas
 * no banco alvo, proprietário identificado (ou ausência provada) e
 * auditoria registrada — nessa ordem.
 */

export interface AddressReferenceCounts {
  userResidences: number;
  businessData: number;
  professionalData: number;
  touristPoints: number;
  publicBusinessSearch: number;
  rideRequestsPickup: number;
  rideRequestsDropoff: number;
  /** Recibos da operação transacional; 0 antes do rollout da #660. */
  businessOperationReceipts: number;
}

export interface AddressOrphanFacts {
  addressId: string;
  ownerUserId: string | null;
  isVerified: boolean;
  verificationStatus: string | null;
  createdAt: string;
  updatedAt: string;
  references: AddressReferenceCounts;
  /** Donos distintos entre as referências, quando conhecidos. */
  referenceOwnerIds?: readonly string[];
}

export type AddressOrphanCategory =
  | 'referenced'
  | 'shared-referenced'
  | 'owner-held-unreferenced'
  | 'verified-unreferenced'
  | 'orphan-candidate';

export type AddressOrphanAction =
  | 'none'
  | 'review-owner'
  | 'review-catalog'
  | 'audit-before-any-deletion';

export interface AddressOrphanClassification {
  addressId: string;
  category: AddressOrphanCategory;
  action: AddressOrphanAction;
  totalReferences: number;
  /** Informativo apenas: idade nunca é critério de órfão. */
  ageDays: number | null;
  reasons: string[];
}

export function totalAddressReferences(
  references: AddressReferenceCounts,
): number {
  return (
    references.userResidences +
    references.businessData +
    references.professionalData +
    references.touristPoints +
    references.publicBusinessSearch +
    references.rideRequestsPickup +
    references.rideRequestsDropoff +
    references.businessOperationReceipts
  );
}

function ageDays(createdAt: string, now: Date): number | null {
  const created = Date.parse(createdAt);
  if (Number.isNaN(created)) return null;
  return Math.max(0, Math.floor((now.getTime() - created) / 86_400_000));
}

export function classifyAddressOrphan(
  facts: AddressOrphanFacts,
  now: Date = new Date(),
): AddressOrphanClassification {
  const total = totalAddressReferences(facts.references);
  const base = {
    addressId: facts.addressId,
    totalReferences: total,
    ageDays: ageDays(facts.createdAt, now),
  };

  if (total > 0) {
    const owners = new Set(facts.referenceOwnerIds ?? []);
    if (owners.size > 1) {
      return {
        ...base,
        category: 'shared-referenced',
        action: 'none',
        reasons: [
          `${total} referência(s) de ${owners.size} proprietários distintos: endereço compartilhado, nunca candidato.`,
        ],
      };
    }
    return {
      ...base,
      category: 'referenced',
      action: 'none',
      reasons: [`${total} referência(s) real(is) encontrada(s).`],
    };
  }

  if (facts.ownerUserId) {
    return {
      ...base,
      category: 'owner-held-unreferenced',
      action: 'review-owner',
      reasons: [
        'Sem referências, mas com proprietário: pode ser rascunho/residência ainda não ligada. Revisar com o dono, não é órfão provado.',
      ],
    };
  }

  if (facts.isVerified || facts.verificationStatus === 'verified') {
    return {
      ...base,
      category: 'verified-unreferenced',
      action: 'review-catalog',
      reasons: [
        'Sem referências e sem proprietário, mas verificado: pode ser catálogo público. Revisar origem antes de qualquer conclusão.',
      ],
    };
  }

  return {
    ...base,
    category: 'orphan-candidate',
    action: 'audit-before-any-deletion',
    reasons: [
      'Zero referências em todas as fontes conhecidas, sem proprietário e não verificado.',
      'Candidato apenas para auditoria manual: idade não foi usada como critério e nenhuma deleção é autorizada por esta classificação.',
    ],
  };
}

export interface AddressOrphanReportSummary {
  total: number;
  byCategory: Record<AddressOrphanCategory, number>;
  orphanCandidateIds: string[];
}

export function summarizeAddressOrphanReport(
  classifications: readonly AddressOrphanClassification[],
): AddressOrphanReportSummary {
  const byCategory: Record<AddressOrphanCategory, number> = {
    referenced: 0,
    'shared-referenced': 0,
    'owner-held-unreferenced': 0,
    'verified-unreferenced': 0,
    'orphan-candidate': 0,
  };
  const orphanCandidateIds: string[] = [];
  for (const item of classifications) {
    byCategory[item.category] += 1;
    if (item.category === 'orphan-candidate') {
      orphanCandidateIds.push(item.addressId);
    }
  }
  return { total: classifications.length, byCategory, orphanCandidateIds };
}
