/**
 * Modelo puro do nó de grupo territorial (árvore do Admin Território).
 *
 * Honestidade de leitura:
 * - `member_ids` presente é a lista SSOT: conta ids únicos (duplicado não
 *   infla), membro que não resolve em `allLocations` NÃO some em silêncio
 *   (vira `unresolvedCount` visível) e lista vazia confirmada é 0 de verdade.
 * - Sem `member_ids`, só usa `member_count` se for inteiro >= 0; ausente ou
 *   inválido é "não informado", nunca 0 inventado.
 * - `member_count` válido divergente da lista de ids é sinalizado, não
 *   escondido atrás de um dos dois números.
 * - Status: `pending` é "Pendente" (não "Inativo"); fora do contrato é
 *   "Status desconhecido". Só `active` habilita os toggles (fail-closed).
 */

export interface TerritorialGroupNodeModelInput {
  readonly status: string;
  readonly member_ids?: readonly string[] | null;
  readonly member_count?: number | null;
}

export interface TerritorialGroupNodeLocationRef {
  readonly id: string;
  readonly name: string;
}

export interface TerritorialGroupNodeState {
  readonly memberNames: readonly string[];
  readonly unresolvedCount: number;
  readonly memberCount: number | null;
  readonly memberCountLabel: string;
  readonly declaredCountDiverges: boolean;
  readonly statusLabel: string | null;
  readonly canToggle: boolean;
}

function validDeclaredCount(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= 0
    ? value
    : null;
}

export function deriveTerritorialGroupNodeState(
  group: TerritorialGroupNodeModelInput,
  allLocations: readonly TerritorialGroupNodeLocationRef[],
): TerritorialGroupNodeState {
  const declaredCount = validDeclaredCount(group.member_count);
  const hasMemberIds = Array.isArray(group.member_ids);

  let memberNames: string[] = [];
  let unresolvedCount = 0;
  let memberCount: number | null = declaredCount;
  let declaredCountDiverges = false;

  if (hasMemberIds) {
    const uniqueIds = [
      ...new Set(
        (group.member_ids ?? []).filter(
          (id): id is string => typeof id === "string" && id.length > 0,
        ),
      ),
    ];
    const nameById = new Map(allLocations.map((l) => [l.id, l.name]));
    for (const id of uniqueIds) {
      const name = nameById.get(id);
      if (typeof name === "string" && name.length > 0) {
        memberNames.push(name);
      } else {
        unresolvedCount += 1;
      }
    }
    memberNames = memberNames.sort((a, b) => a.localeCompare(b, "pt-BR"));
    memberCount = uniqueIds.length;
    declaredCountDiverges =
      declaredCount !== null && declaredCount !== uniqueIds.length;
  }

  const memberCountLabel =
    memberCount === null
      ? "Bairros não informados"
      : memberCount === 1
        ? "1 bairro"
        : `${memberCount} bairros`;

  const statusLabel =
    group.status === "active"
      ? null
      : group.status === "inactive"
        ? "Inativo"
        : group.status === "pending"
          ? "Pendente"
          : "Status desconhecido";

  return {
    memberNames,
    unresolvedCount,
    memberCount,
    memberCountLabel,
    declaredCountDiverges,
    statusLabel,
    canToggle: group.status === "active",
  };
}
