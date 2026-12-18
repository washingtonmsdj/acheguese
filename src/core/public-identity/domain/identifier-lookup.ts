/**
 * Guarda de lookup de identificador — fonte única para os adapters.
 *
 * `policy.normalize` trunca no máximo (geração a partir de nome longo,
 * ondas 16/17). Num lookup isso é ambíguo: um identificador acima do
 * máximo casaria a entidade dona do prefixo truncado. Lookup acima do
 * máximo nunca é um identificador canônico, então o adapter rejeita
 * antes de normalizar/consultar (fail-closed). Quem tem um nome longo
 * deve gerar o identificador via policy/PublicIdentityService antes.
 */
import type { IdentityPolicy } from "./IdentityPolicy";

export function isIdentifierWithinMax(
  policy: IdentityPolicy,
  identifier: string,
): boolean {
  return identifier.length <= policy.maxLength;
}

export function assertIdentifierWithinMax(
  policy: IdentityPolicy,
  identifier: string,
): void {
  if (!isIdentifierWithinMax(policy, identifier)) {
    throw new Error(
      `Identificador acima do máximo de ${policy.maxLength} caracteres para ${policy.entityType}`,
    );
  }
}
