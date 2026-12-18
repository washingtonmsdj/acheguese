import { describe, expect, it } from "vitest";
import { BusinessIdentityPolicy } from "../BusinessIdentityPolicy";
import { CommunicationChannelIdentityPolicy } from "../CommunicationChannelIdentityPolicy";
import { ProfessionalIdentityPolicy } from "../ProfessionalIdentityPolicy";
import { ProfileIdentityPolicy } from "../ProfileIdentityPolicy";
import type { IdentityPolicy } from "../../domain/IdentityPolicy";

/**
 * O16-D3: truncamento-com-sufixo vale para TODAS as policies de
 * identidade, não só business (onda 16). Nome longo não pode
 * inviabilizar a geração, e sufixo (reservado ou contador, incl.
 * contador de 2 dígitos) sempre cabe no máximo da policy.
 */
const cases: Array<{
  policy: IdentityPolicy;
  longName: string;
  separator: string;
  reservedSuffix: string;
}> = [
  {
    policy: new BusinessIdentityPolicy(),
    longName:
      "Restaurante Sabor da Terra Comida Caseira Nordestina da Família Silva",
    separator: "-",
    reservedSuffix: "-empresa",
  },
  {
    policy: new ProfessionalIdentityPolicy(),
    longName:
      "Consultoria Especializada em Gastronomia Regional Nordestina e " +
      "Gestão de Restaurantes Familiares do Recôncavo Baiano Inteiro",
    separator: "-",
    reservedSuffix: "-profissional",
  },
  {
    policy: new CommunicationChannelIdentityPolicy(),
    longName:
      "Canal Comunitário de Avisos do Bairro e da Gastronomia Local " +
      "para Moradores Comerciantes e Visitantes da Região Metropolitana",
    separator: "-",
    reservedSuffix: "-canal",
  },
  {
    policy: new ProfileIdentityPolicy(),
    longName: "Maria Clara dos Santos Oliveira Ferreira",
    separator: "_",
    reservedSuffix: "1",
  },
];

describe.each(cases)(
  "$policy.entityType: nome longo e sufixo cabem no máximo",
  ({ policy, longName, separator, reservedSuffix }) => {
    it("normalize trunca no máximo, válido e sem separador final", () => {
      const identifier = policy.normalize(longName);
      expect(identifier.length).toBeLessThanOrEqual(policy.maxLength);
      expect(policy.validate(identifier).valid).toBe(true);
      if (separator) expect(identifier.endsWith(separator)).toBe(false);
    });

    it("colisão no truncado: contador cabe no máximo", () => {
      const base = policy.normalize(longName);
      const suggestion = policy.suggest(longName, [base]);
      expect(suggestion).not.toBe(base);
      expect(suggestion.length).toBeLessThanOrEqual(policy.maxLength);
      expect(policy.validate(suggestion).valid).toBe(true);
      expect(suggestion.endsWith("1")).toBe(true);
    });

    it("contador de 2 dígitos também cabe (base no máximo)", () => {
      const base = "a".repeat(policy.maxLength);
      const taken = [base];
      for (let counter = 1; counter <= 9; counter += 1) {
        const suffix = `${separator === "_" ? "" : separator}${counter}`;
        taken.push(
          `${"a".repeat(policy.maxLength - suffix.length)}${suffix}`,
        );
      }
      const suggestion = policy.suggest(base, taken);
      const suffix10 = `${separator === "_" ? "" : separator}10`;
      expect(suggestion).toBe(
        `${"a".repeat(policy.maxLength - suffix10.length)}${suffix10}`,
      );
      expect(policy.validate(suggestion).valid).toBe(true);
    });

    it("reservado ganha sufixo da policy e continua válido", () => {
      const reserved = policy.getReservedNames()[0];
      expect(reserved).toBeTruthy();
      const suggestion = policy.suggest(reserved, []);
      expect(suggestion).not.toBe(reserved);
      expect(suggestion.endsWith(reservedSuffix)).toBe(true);
      expect(policy.validate(suggestion).valid).toBe(true);
      expect(policy.isReserved(suggestion)).toBe(false);
    });
  },
);
