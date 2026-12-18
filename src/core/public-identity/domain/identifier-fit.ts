/**
 * Encaixe de identificador no máximo da policy — fonte única para
 * todas as policies de identidade (business/profile/professional/
 * communication_channel). Nome longo não inviabiliza a geração:
 * a base trunca no máximo (sem separador final) e o sufixo
 * (reservado ou contador) sempre cabe, truncando a base.
 */

export function truncateIdentifier(
  value: string,
  maxLength: number,
  separator: string,
): string {
  const truncated = value.slice(0, maxLength);
  return separator
    ? truncated.replace(new RegExp(`${separator}+$`), "")
    : truncated;
}

export function fitIdentifierWithSuffix(
  base: string,
  suffix: string,
  maxLength: number,
  separator: string,
): string {
  const stem = truncateIdentifier(
    base,
    Math.max(0, maxLength - suffix.length),
    separator,
  );
  return `${stem}${suffix}`;
}
