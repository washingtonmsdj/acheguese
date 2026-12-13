import type { HoodSlug } from "./territoryContent";

/** População por bairro — CONDER, camada censo_2022_bairros (POP_TOTAL), dados IBGE. */
export type Hood4 = Exclude<HoodSlug, "complexo">;

export type PopulationEntry = {
  hood: Hood4;
  people: number;
  extra?: string;
};

export const SOURCE_LABEL = "CONDER (dados do IBGE)";
export const SOURCE_URL = "https://mapas.conder.ba.gov.br";

export const POPULATION: PopulationEntry[] = [
  {
    hood: "nordeste-de-amaralina",
    people: 20680,
    extra: "Cerca de 90,6% se declaram pretos ou pardos (8.719 pretos e 10.023 pardos), segundo o Jornal Massa.",
  },
  { hood: "santa-cruz", people: 21494 },
  { hood: "vale-das-pedrinhas", people: 6129 },
  { hood: "chapada-do-rio-vermelho", people: 20106 },
];

export const SALVADOR_2022 = 2417678;
export const TOTAL_COMPLEXO = POPULATION.reduce((sum, p) => sum + p.people, 0);
