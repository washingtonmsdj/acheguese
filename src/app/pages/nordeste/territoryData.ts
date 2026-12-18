/**
 * Dados do território — GERADO, não editar à mão.
 * Origem: exportação do space achegue-se-complexo-do-nordeste-de-amaralina (10/12/2026).
 * Filtros: empresas só com status "validada"; lugares sem fonte única, sem registros
 * históricos/extintos; endereços sem trechos "a confirmar"; descrições internas omitidas.
 * Chave estável: `id` do space.
 *
 * Contrato do produtor de horário (onda 17): o gerador emite este import e o
 * campo opcional `openingHours` abaixo; sem vínculo verificado
 * id-do-space -> business_data.id e sem linhas em business_hours, o campo é
 * OMITIDO (nunca horário inventado).
 */
import type { BusinessHours } from "@/core/business/types";

export type HoodSlug =
  | "nordeste-de-amaralina"
  | "santa-cruz"
  | "vale-das-pedrinhas"
  | "chapada-do-rio-vermelho"
  | "complexo";

export const HOOD_LABELS: Record<HoodSlug, string> = {
  "nordeste-de-amaralina": "Nordeste de Amaralina",
  "santa-cruz": "Santa Cruz",
  "vale-das-pedrinhas": "Vale das Pedrinhas",
  "chapada-do-rio-vermelho": "Chapada do Rio Vermelho",
  complexo: "Atende o Complexo",
};

export type BusinessGroup = "comer" | "mercado" | "saude" | "casa" | "beleza" | "educacao" | "servicos";
export const BUSINESS_GROUP_LABELS: Record<BusinessGroup, string> = {
  "comer": "Comer e beber",
  "mercado": "Mercado e conveniência",
  "saude": "Saúde e bem-estar",
  "casa": "Casa e construção",
  "beleza": "Beleza e moda",
  "educacao": "Educação",
  "servicos": "Serviços"
};

export type PlaceType = "saude" | "seguranca" | "social" | "educacao" | "transporte" | "cultura";
export const PLACE_TYPE_LABELS: Record<PlaceType, string> = {
  "saude": "Saúde",
  "seguranca": "Segurança",
  "social": "Assistência e projetos",
  "educacao": "Escolas e creches",
  "transporte": "Transporte",
  "cultura": "Cultura, esporte e lazer"
};

export interface TerritoryBusiness {
  id: number;
  name: string;
  category: string;
  group: BusinessGroup;
  hood: HoodSlug;
  address: string;
  phone: string;
  instagram: string;
  website: string;
  /**
   * Horário semanal canônico PT ({segunda:{open,close,closed}}), projeção
   * das tabelas SSOT business_hours feita pelo gerador. Ausente = sem
   * horário informado ("sem-horario" na vitrine), nunca "fechado".
   */
  openingHours?: BusinessHours;
}

export interface TerritoryPlace {
  id: number;
  name: string;
  type: PlaceType;
  kind: string;
  hood: HoodSlug;
  address: string;
  phone: string;
  instagram: string;
  website: string;
  /** tipo da oportunidade aberta (curso, programa…); vazio quando não há */
  opportunity: string;
}

export interface TerritoryBusLine {
  id: number;
  code: string;
  route: string;
  hood: HoodSlug;
}

export const TERRITORY_DATA_EXPORTED_AT = "2026-12-10";
export const TERRITORY_TOTALS = { businessesMapped: 362, placesMapped: 128 } as const;

export const BUSINESSES: readonly TerritoryBusiness[] = [
  {
    "id": 225,
    "name": "A Veterinária — Clínica para Cães e Gatos em Nordeste",
    "category": "Clínica veterinária",
    "group": "saude",
    "hood": "nordeste-de-amaralina",
    "address": "3ª Travessa Reinaldo Matos, 12",
    "phone": "(71) 3248-3595",
    "instagram": "@aveterinariaoficial",
    "website": ""
  },
  {
    "id": 35,
    "name": "Abelhinha Kids",
    "category": "Artigos infantis",
    "group": "beleza",
    "hood": "santa-cruz",
    "address": "Rua Onze de Novembro, 487, Loja 02",
    "phone": "(71) 99605-5390",
    "instagram": "",
    "website": ""
  },
  {
    "id": 69,
    "name": "Academia For Fitness",
    "category": "Academia",
    "group": "saude",
    "hood": "chapada-do-rio-vermelho",
    "address": "Av. Vale das Pedrinhas, 69, Ed. MG Center, Loja 1º andar",
    "phone": "(71) 3161-7181",
    "instagram": "@forfitnessvale",
    "website": ""
  },
  {
    "id": 76,
    "name": "Academia Nordeste Fitness",
    "category": "Academia",
    "group": "saude",
    "hood": "nordeste-de-amaralina",
    "address": "1ª Travessa Cristóvão Ferreira, 15",
    "phone": "(71) 98953-8237",
    "instagram": "@academianordestefitness",
    "website": ""
  },
  {
    "id": 321,
    "name": "Acarajé da Meury",
    "category": "Acarajé e baiana",
    "group": "comer",
    "hood": "vale-das-pedrinhas",
    "address": "R. Raimundo Viana, 66",
    "phone": "(71) 98637-8987",
    "instagram": "",
    "website": ""
  },
  {
    "id": 97,
    "name": "Acas Fitness",
    "category": "Academia",
    "group": "saude",
    "hood": "vale-das-pedrinhas",
    "address": "Av. Vale das Pedrinhas, 721, Edif. Feirão do Vale Supermercado, loja 2",
    "phone": "(71) 98792-3234",
    "instagram": "@acasfitness1",
    "website": ""
  },
  {
    "id": 79,
    "name": "Associação dos Moradores do Nordeste de Amaralina",
    "category": "Associação de moradores",
    "group": "servicos",
    "hood": "nordeste-de-amaralina",
    "address": "Rua Elenita, 41",
    "phone": "(71) 3240-0596",
    "instagram": "",
    "website": ""
  },
  {
    "id": 81,
    "name": "Atakarejo — Amaralina / Nordeste de Amaralina",
    "category": "Atacadão",
    "group": "mercado",
    "hood": "nordeste-de-amaralina",
    "address": "Rua Jânio Quadros, 2",
    "phone": "(71) 3460-8700",
    "instagram": "@oficialatakarejo",
    "website": "https://atakarejo.com.br/"
  },
  {
    "id": 276,
    "name": "Aurizio dos Santos Moraes Neto — Bebidas",
    "category": "Comércio varejista de bebidas",
    "group": "mercado",
    "hood": "chapada-do-rio-vermelho",
    "address": "Rua Coreia do Sul, 440",
    "phone": "(71) 99291-5958",
    "instagram": "",
    "website": ""
  },
  {
    "id": 206,
    "name": "Açaí da Lu",
    "category": "Açaí e sorveteria",
    "group": "comer",
    "hood": "santa-cruz",
    "address": "Av. Vale das Pedrinhas, 1132",
    "phone": "(71) 98725-0553",
    "instagram": "@acai_da_lu",
    "website": "https://www.ifood.com.br/delivery/salvador-ba/acai-da-lu--vale-das-pedrinhas-santa-cruz/60111c6c-7d9d-46bc-a933-d04f9fcfc57e"
  },
  {
    "id": 53,
    "name": "Açaí do Gordo",
    "category": "Açaí e sorveteria",
    "group": "comer",
    "hood": "vale-das-pedrinhas",
    "address": "4 lojas: L01 Santa Cruz (Praça do Elite); L02 Vale, final de linha (Praça Ana Siron); L03 Nordeste, Rua Reinaldo de Matos, 15 (frente à Gilzan); L04 Vale, entrada (Praça Mico Preto).",
    "phone": "(71) 98362-7645",
    "instagram": "@oacaidogordooficial",
    "website": "https://acai-do-gordo.ola.click/"
  },
  {
    "id": 102,
    "name": "Baianão — Vale das Pedrinhas",
    "category": "Móveis e eletrodomésticos",
    "group": "casa",
    "hood": "vale-das-pedrinhas",
    "address": "Av. Vale das Pedrinhas, 834",
    "phone": "(71) 3500-8383",
    "instagram": "@baianaomoveis",
    "website": "https://baianao.com.br/"
  },
  {
    "id": 118,
    "name": "Bar e Restaurante da Florzinha",
    "category": "Restaurante e marmita",
    "group": "comer",
    "hood": "vale-das-pedrinhas",
    "address": "Rua Reinaldo de Matos, 40, localidade Dois Corações",
    "phone": "(71) 98641-0159",
    "instagram": "@barerestaurantedaflorzinha",
    "website": ""
  },
  {
    "id": 291,
    "name": "Boteco do Luiz",
    "category": "Bar e petiscos",
    "group": "comer",
    "hood": "santa-cruz",
    "address": "Rua Onze de Novembro, 145, Santa Cruz",
    "phone": "(71) 98830-2395",
    "instagram": "",
    "website": ""
  },
  {
    "id": 217,
    "name": "Camarim 4 Patas",
    "category": "Pet shop",
    "group": "servicos",
    "hood": "nordeste-de-amaralina",
    "address": "Rua Alfredo Guimarães, 5, 1º andar",
    "phone": "(71) 99956-3107",
    "instagram": "@camarim.4patas",
    "website": ""
  },
  {
    "id": 96,
    "name": "Casa de Carnes Bomfile",
    "category": "Açougue",
    "group": "mercado",
    "hood": "vale-das-pedrinhas",
    "address": "Av. Vale das Pedrinhas, 22",
    "phone": "(71) 98801-3333",
    "instagram": "@bomfilecarnes",
    "website": ""
  },
  {
    "id": 221,
    "name": "Casa Rosa — Nutrição, Saúde da Mulher e Estética",
    "category": "Nutrição, saúde da mulher e estética",
    "group": "saude",
    "hood": "nordeste-de-amaralina",
    "address": "Rua do Norte, 175",
    "phone": "(71) 99215-9144",
    "instagram": "@camilacoelho_estetica",
    "website": ""
  },
  {
    "id": 89,
    "name": "Central dos Óculos",
    "category": "Ótica",
    "group": "saude",
    "hood": "nordeste-de-amaralina",
    "address": "Rua Cristóvão Ferreira, 17",
    "phone": "(71) 3052-6212",
    "instagram": "@otic.acentral",
    "website": ""
  },
  {
    "id": 29,
    "name": "Centro de Ensino Maranata",
    "category": "Educação",
    "group": "educacao",
    "hood": "chapada-do-rio-vermelho",
    "address": "Rua da Arábia, 127",
    "phone": "(71) 99151-1865",
    "instagram": "@escola_maranata_kids",
    "website": ""
  },
  {
    "id": 2,
    "name": "Centro Educacional Pincel Mágico — Educando Para O Futuro",
    "category": "Educação",
    "group": "educacao",
    "hood": "chapada-do-rio-vermelho",
    "address": "Rua Antonio Casaes, 270",
    "phone": "(71) 3240-6239",
    "instagram": "@_magicopincel",
    "website": ""
  },
  {
    "id": 100,
    "name": "Churrascaria e Pizzaria Supremo",
    "category": "Espetinho e churrasco",
    "group": "comer",
    "hood": "vale-das-pedrinhas",
    "address": "Rua Raimundo Viana, 44, loja térreo",
    "phone": "(71) 3052-7546",
    "instagram": "",
    "website": ""
  },
  {
    "id": 94,
    "name": "CLINORT — Centro Odontomédico do Nordeste",
    "category": "Clínica odontológica",
    "group": "saude",
    "hood": "nordeste-de-amaralina",
    "address": "Rua Reinaldo de Matos, 22",
    "phone": "(71) 3345-6678",
    "instagram": "@clinort_odonto",
    "website": ""
  },
  {
    "id": 88,
    "name": "Clínica Nordeste de Amaralina (CNA)",
    "category": "Clínica médica",
    "group": "saude",
    "hood": "nordeste-de-amaralina",
    "address": "Rua Cristóvão Ferreira, 2, 1º andar",
    "phone": "(71) 3347-6464",
    "instagram": "@cnaclinica",
    "website": ""
  },
  {
    "id": 17,
    "name": "Clínica Oftalmológica Prisma",
    "category": "Clínica oftalmológica",
    "group": "saude",
    "hood": "nordeste-de-amaralina",
    "address": "Av. Vale das Pedrinhas, Rua Principal, 706",
    "phone": "(71) 98776-9156",
    "instagram": "@clinicaprismaoftalmologica",
    "website": ""
  },
  {
    "id": 136,
    "name": "Colégio Alicerce",
    "category": "Escola particular",
    "group": "educacao",
    "hood": "nordeste-de-amaralina",
    "address": "Rua Alto do Capim, 42",
    "phone": "(71) 3240-0180",
    "instagram": "",
    "website": ""
  },
  {
    "id": 38,
    "name": "Conceytos Modas",
    "category": "Vestuário",
    "group": "beleza",
    "hood": "santa-cruz",
    "address": "Rua Onze de Novembro, 522, Loja Térreo",
    "phone": "",
    "instagram": "",
    "website": ""
  },
  {
    "id": 262,
    "name": "Construonze",
    "category": "Materiais de construção",
    "group": "casa",
    "hood": "nordeste-de-amaralina",
    "address": "Rua Francisco Sales, 176",
    "phone": "",
    "instagram": "",
    "website": ""
  },
  {
    "id": 9,
    "name": "Creche Escola Tia Meire",
    "category": "Educação",
    "group": "educacao",
    "hood": "chapada-do-rio-vermelho",
    "address": "Rua Alagoas, 76",
    "phone": "(71) 3345-4156",
    "instagram": "@crechetiameire",
    "website": ""
  },
  {
    "id": 16,
    "name": "Disk Ótica",
    "category": "Ótica",
    "group": "saude",
    "hood": "nordeste-de-amaralina",
    "address": "Av. Vale das Pedrinhas, 714",
    "phone": "(71) 3345-5659",
    "instagram": "@diskoticaa",
    "website": ""
  },
  {
    "id": 198,
    "name": "Doces & Cia — Dc Doces",
    "category": "Doceria e confeitaria",
    "group": "comer",
    "hood": "nordeste-de-amaralina",
    "address": "Av. Vale das Pedrinhas, 718",
    "phone": "(71) 9722-2711",
    "instagram": "@docesseciia",
    "website": ""
  },
  {
    "id": 110,
    "name": "Dogão Master",
    "category": "Lanchonete e hambúrguer",
    "group": "comer",
    "hood": "santa-cruz",
    "address": "Rua Onze de Novembro, 399, Santa Cruz",
    "phone": "(71) 98329-0903",
    "instagram": "@doogaomaster",
    "website": ""
  },
  {
    "id": 125,
    "name": "Donna Maroka",
    "category": "Moda feminina",
    "group": "beleza",
    "hood": "nordeste-de-amaralina",
    "address": "Av. Vale das Pedrinhas, 1020",
    "phone": "(71) 98891-8551",
    "instagram": "@donnamarokaloja",
    "website": ""
  },
  {
    "id": 61,
    "name": "Drogaria Ideal",
    "category": "Farmácia",
    "group": "saude",
    "hood": "santa-cruz",
    "address": "Rua Onze de Novembro, 717, Loja 01",
    "phone": "(71) 99967-3200",
    "instagram": "",
    "website": ""
  },
  {
    "id": 55,
    "name": "Drogaria Mais Bahia",
    "category": "Farmácia",
    "group": "saude",
    "hood": "santa-cruz",
    "address": "Rua Onze de Novembro, 780-E, Loja Térreo",
    "phone": "(71) 98535-1560",
    "instagram": "",
    "website": ""
  },
  {
    "id": 63,
    "name": "Drogaria Popular",
    "category": "Farmácia",
    "group": "saude",
    "hood": "santa-cruz",
    "address": "Rua Onze de Novembro, 493, Loja Térreo",
    "phone": "(71) 3014-1185",
    "instagram": "@drogariapopularssa",
    "website": ""
  },
  {
    "id": 224,
    "name": "Drogarias Poupa Brasil — Final de Linha",
    "category": "Farmácia",
    "group": "saude",
    "hood": "nordeste-de-amaralina",
    "address": "Rua Reinaldo de Matos, 7, final de linha",
    "phone": "(71) 99194-8898",
    "instagram": "@poupabrasil.nordestedeamaralin",
    "website": ""
  },
  {
    "id": 4,
    "name": "Drogarias Poupa Brasil — Nordeste Amaralina",
    "category": "Farmácia",
    "group": "saude",
    "hood": "nordeste-de-amaralina",
    "address": "Rua do Norte, 116",
    "phone": "(71) 98478-8070",
    "instagram": "@farmaciapoupabrasil.amaralina",
    "website": ""
  },
  {
    "id": 211,
    "name": "Dupla Burger",
    "category": "Lanchonete e hambúrguer",
    "group": "comer",
    "hood": "vale-das-pedrinhas",
    "address": "Av. Vale das Pedrinhas, 161",
    "phone": "(71) 99395-3214",
    "instagram": "@duplaburguer.ofcial",
    "website": ""
  },
  {
    "id": 8,
    "name": "Edmilson Almeida Ferreira do Mercadinho",
    "category": "Mercadinho",
    "group": "mercado",
    "hood": "santa-cruz",
    "address": "Rua Onze de Novembro, 816, Loja Térreo",
    "phone": "(71) 98623-2787",
    "instagram": "",
    "website": ""
  },
  {
    "id": 140,
    "name": "Educandário Maria Peixoto",
    "category": "Escola particular",
    "group": "educacao",
    "hood": "vale-das-pedrinhas",
    "address": "Av. Vale das Pedrinhas, 817",
    "phone": "(71) 98855-2956",
    "instagram": "@educandariomariapeixoto",
    "website": ""
  },
  {
    "id": 135,
    "name": "Escola Bidu",
    "category": "Escola particular",
    "group": "educacao",
    "hood": "chapada-do-rio-vermelho",
    "address": "Rua Coreia do Norte, 9",
    "phone": "(71) 3248-7346",
    "instagram": "",
    "website": ""
  },
  {
    "id": 13,
    "name": "Escola Creche Gente do Futuro",
    "category": "Educação",
    "group": "educacao",
    "hood": "chapada-do-rio-vermelho",
    "address": "2ª Travessa São Benedito, 155",
    "phone": "(71) 3345-1102",
    "instagram": "@escolagentedofuturo",
    "website": ""
  },
  {
    "id": 270,
    "name": "Escola Dom Pedro I",
    "category": "Escola particular",
    "group": "educacao",
    "hood": "nordeste-de-amaralina",
    "address": "Travessa Professor João Luís Barreiro, 59 (Portão 2; Portão 1: Rua Elenita, 41)",
    "phone": "(71) 3240-0596",
    "instagram": "@escoladompedro1oficial",
    "website": ""
  },
  {
    "id": 25,
    "name": "Escola e Creche Aconchego de Criança",
    "category": "Educação",
    "group": "educacao",
    "hood": "chapada-do-rio-vermelho",
    "address": "Rua Coreia do Sul, 187",
    "phone": "(71) 98628-2168",
    "instagram": "@escolaaconchegodecrianca0310",
    "website": ""
  },
  {
    "id": 117,
    "name": "Escola Horizontes do Saber",
    "category": "Escola",
    "group": "educacao",
    "hood": "chapada-do-rio-vermelho",
    "address": "Rua Coreia do Norte, 49E, loja e sobreloja",
    "phone": "(71) 3248-9371",
    "instagram": "@escolahorizontesdosaber",
    "website": ""
  },
  {
    "id": 11,
    "name": "Escola Por Princípios de Amaralina",
    "category": "Educação",
    "group": "educacao",
    "hood": "chapada-do-rio-vermelho",
    "address": "Rua da Líbia, 45",
    "phone": "(71) 3240-4786",
    "instagram": "",
    "website": ""
  },
  {
    "id": 268,
    "name": "Escola Professor Bernardino Moreira",
    "category": "Escola particular",
    "group": "educacao",
    "hood": "nordeste-de-amaralina",
    "address": "Rua Reinaldo de Matos, 6",
    "phone": "(71) 3346-6339",
    "instagram": "",
    "website": ""
  },
  {
    "id": 14,
    "name": "Escola Shalom",
    "category": "Educação",
    "group": "educacao",
    "hood": "chapada-do-rio-vermelho",
    "address": "Rua São Patrício, 22",
    "phone": "(71) 3346-1379",
    "instagram": "",
    "website": ""
  },
  {
    "id": 47,
    "name": "Estrela do Vale Mini Mercado Lanchonete e Padaria",
    "category": "Café e padaria",
    "group": "comer",
    "hood": "vale-das-pedrinhas",
    "address": "Rua Padroeira do Brasil, 100, Loja Térreo",
    "phone": "(71) 99970-5770",
    "instagram": "",
    "website": ""
  },
  {
    "id": 57,
    "name": "Farma Nova",
    "category": "Farmácia",
    "group": "saude",
    "hood": "santa-cruz",
    "address": "Rua Ipiranga, 32, Loja Térreo",
    "phone": "(71) 3347-3319",
    "instagram": "",
    "website": ""
  },
  {
    "id": 27,
    "name": "Farmácia da Chapada",
    "category": "Farmácia",
    "group": "saude",
    "hood": "chapada-do-rio-vermelho",
    "address": "Rua Coreia do Sul, 203",
    "phone": "(71) 3248-0976",
    "instagram": "",
    "website": ""
  },
  {
    "id": 50,
    "name": "Farmácia São Roque",
    "category": "Farmácia",
    "group": "saude",
    "hood": "vale-das-pedrinhas",
    "address": "Av. Vale das Pedrinhas, 802, Loja Lj",
    "phone": "(71) 99696-8697",
    "instagram": "@farmaciasaoroque1997",
    "website": ""
  },
  {
    "id": 267,
    "name": "Fernando Mudesa — Materiais de Construção",
    "category": "Materiais de construção",
    "group": "casa",
    "hood": "nordeste-de-amaralina",
    "address": "Rua José Rodrigues de Oliveira, 331",
    "phone": "(71) 3491-4834",
    "instagram": "",
    "website": ""
  },
  {
    "id": 257,
    "name": "Flomart Materiais de Construção",
    "category": "Materiais de construção",
    "group": "casa",
    "hood": "vale-das-pedrinhas",
    "address": "Rua Gilberto Maltez, 324 (Av. Vale das Pedrinhas)",
    "phone": "(71) 98235-0887",
    "instagram": "",
    "website": ""
  },
  {
    "id": 39,
    "name": "Frigorífico do Mané",
    "category": "Açougue",
    "group": "mercado",
    "hood": "santa-cruz",
    "address": "Rua Onze de Novembro, 765",
    "phone": "(71) 3205-5532",
    "instagram": "@frigorificodomane",
    "website": "https://frigorificodomane.com.br/"
  },
  {
    "id": 1,
    "name": "Gilzan Delicatessen",
    "category": "Café e padaria",
    "group": "comer",
    "hood": "nordeste-de-amaralina",
    "address": "Rua Reinaldo de Matos, 26, Loja",
    "phone": "(71) 3326-0866",
    "instagram": "@gilzannordeste",
    "website": ""
  },
  {
    "id": 95,
    "name": "Grill do Vale — Churrascaria e Restaurante",
    "category": "Espetinho e churrasco",
    "group": "comer",
    "hood": "santa-cruz",
    "address": "Av. Vale das Pedrinhas, 816",
    "phone": "(71) 98859-0230",
    "instagram": "@grilldovale",
    "website": ""
  },
  {
    "id": 48,
    "name": "Gás Carvalho",
    "category": "Gás",
    "group": "mercado",
    "hood": "vale-das-pedrinhas",
    "address": "Av. Vale das Pedrinhas, 21, Loja",
    "phone": "(71) 98880-5004",
    "instagram": "",
    "website": ""
  },
  {
    "id": 287,
    "name": "Jario Santos da Silva (Hortifruti)",
    "category": "Hortifruti",
    "group": "mercado",
    "hood": "vale-das-pedrinhas",
    "address": "Rua Raimundo Viana, 439, Loja Térreo",
    "phone": "(71) 99218-9947",
    "instagram": "",
    "website": ""
  },
  {
    "id": 237,
    "name": "Kairós Smartphone Assistência Técnica",
    "category": "Assistência técnica de celular",
    "group": "servicos",
    "hood": "vale-das-pedrinhas",
    "address": "Rua Profa. Natália Vinhais, 220",
    "phone": "(71) 98112-9682",
    "instagram": "@kairos.smartphone",
    "website": ""
  },
  {
    "id": 219,
    "name": "Laboratório Meddi — Nordeste de Amaralina",
    "category": "Laboratório de análises clínicas",
    "group": "saude",
    "hood": "nordeste-de-amaralina",
    "address": "Rua São Cristóvão Ferreira, 2, 1º andar (Clínica Nordeste de Amaralina)",
    "phone": "(71) 2108-9990",
    "instagram": "",
    "website": ""
  },
  {
    "id": 258,
    "name": "Laço Forte Materiais de Construção",
    "category": "Materiais de construção",
    "group": "casa",
    "hood": "chapada-do-rio-vermelho",
    "address": "Rua Coreia do Sul, 481",
    "phone": "(71) 99103-9144",
    "instagram": "",
    "website": ""
  },
  {
    "id": 260,
    "name": "Lemos Materiais de Construções",
    "category": "Materiais de construção",
    "group": "casa",
    "hood": "nordeste-de-amaralina",
    "address": "Rua Antenor Costa Nuno, 108",
    "phone": "(71) 98782-5933",
    "instagram": "@lemos_construcao108",
    "website": ""
  },
  {
    "id": 275,
    "name": "Lindi Night",
    "category": "Comércio varejista de bebidas",
    "group": "mercado",
    "hood": "chapada-do-rio-vermelho",
    "address": "Rua São Pedro, 142, Quadra 017, Lote 011, AP A1 e 101",
    "phone": "(27) 98811-8344",
    "instagram": "",
    "website": ""
  },
  {
    "id": 232,
    "name": "Livrecar Auto Mecânica (P Nolasco Silva Santos Oficina)",
    "category": "Oficina mecânica",
    "group": "servicos",
    "hood": "nordeste-de-amaralina",
    "address": "Av. Vale das Pedrinhas, 600",
    "phone": "(71) 3240-0819",
    "instagram": "",
    "website": ""
  },
  {
    "id": 154,
    "name": "Loira Mulata Moda",
    "category": "Moda feminina",
    "group": "beleza",
    "hood": "nordeste-de-amaralina",
    "address": "Av. Cristóvão Ferreira, 691",
    "phone": "(71) 98254-7898",
    "instagram": "@loiramulata_moda",
    "website": ""
  },
  {
    "id": 150,
    "name": "Lojão do Vale Materiais de Construção",
    "category": "Materiais de construção",
    "group": "casa",
    "hood": "vale-das-pedrinhas",
    "address": "Av. Vale das Pedrinhas, 659",
    "phone": "(71) 3347-0004",
    "instagram": "@lojaodovale",
    "website": ""
  },
  {
    "id": 269,
    "name": "London London — Curso de Inglês",
    "category": "Curso de idiomas",
    "group": "educacao",
    "hood": "nordeste-de-amaralina",
    "address": "Rua Cristóvão Ferreira, 89",
    "phone": "(71) 3346-6779",
    "instagram": "@londonlondon2008",
    "website": ""
  },
  {
    "id": 91,
    "name": "Loteria Vira Sorte",
    "category": "Casa lotérica",
    "group": "mercado",
    "hood": "nordeste-de-amaralina",
    "address": "Rua Cristóvão Ferreira, 24, Térreo",
    "phone": "(71) 3242-4352",
    "instagram": "",
    "website": ""
  },
  {
    "id": 289,
    "name": "Luxuosa Boutique",
    "category": "Vestuário",
    "group": "beleza",
    "hood": "santa-cruz",
    "address": "Rua do Areal, 327, Santa Cruz",
    "phone": "(71) 99272-6401",
    "instagram": "@luxuosa_boutiique01",
    "website": ""
  },
  {
    "id": 274,
    "name": "Mauricio Nunes dos Santos — Bar",
    "category": "Bar e petiscos",
    "group": "comer",
    "hood": "chapada-do-rio-vermelho",
    "address": "Rua da Índia, 64",
    "phone": "(71) 99306-3315",
    "instagram": "",
    "website": ""
  },
  {
    "id": 54,
    "name": "MegaShop",
    "category": "Loja de variedades",
    "group": "beleza",
    "hood": "vale-das-pedrinhas",
    "address": "Rua Raimundo Viana, 130",
    "phone": "",
    "instagram": "@megashop_valedaspedrinhas",
    "website": ""
  },
  {
    "id": 52,
    "name": "Mercadinho Hortifruti do Povo",
    "category": "Mercado",
    "group": "mercado",
    "hood": "vale-das-pedrinhas",
    "address": "Av. Vale das Pedrinhas, 66",
    "phone": "(71) 99389-9599",
    "instagram": "@mhortifrutidopovo_",
    "website": ""
  },
  {
    "id": 40,
    "name": "Mercadinho Menor Preço",
    "category": "Mercado",
    "group": "mercado",
    "hood": "santa-cruz",
    "address": "Rua Onze de Novembro, 662, Loja 02",
    "phone": "(71) 99985-2414",
    "instagram": "@mercadinhomenorpreco_santacruz",
    "website": ""
  },
  {
    "id": 286,
    "name": "Mercado Central",
    "category": "Mercado",
    "group": "mercado",
    "hood": "vale-das-pedrinhas",
    "address": "Av. Vale das Pedrinhas, 76",
    "phone": "(71) 3248-0226",
    "instagram": "",
    "website": ""
  },
  {
    "id": 132,
    "name": "Mercado de Carne Vidal",
    "category": "Açougue",
    "group": "mercado",
    "hood": "nordeste-de-amaralina",
    "address": "Rua Cristóvão Ferreira, 11",
    "phone": "(71) 3240-7141",
    "instagram": "",
    "website": ""
  },
  {
    "id": 3,
    "name": "Mercado Novo Bom Ponto",
    "category": "Supermercado",
    "group": "mercado",
    "hood": "nordeste-de-amaralina",
    "address": "Rua Cristóvão Ferreira, 2, Loja",
    "phone": "(71) 9724-1738",
    "instagram": "",
    "website": ""
  },
  {
    "id": 15,
    "name": "Mercearia Point Nobre",
    "category": "Mercearia",
    "group": "mercado",
    "hood": "nordeste-de-amaralina",
    "address": "Rua Cristóvão Ferreira, 148",
    "phone": "(71) 3336-7927",
    "instagram": "@merceariapointnobre",
    "website": ""
  },
  {
    "id": 272,
    "name": "MIL LED Comércio e Serviços",
    "category": "Iluminação",
    "group": "casa",
    "hood": "chapada-do-rio-vermelho",
    "address": "Rua Mundo Novo, 105, Edif. Comercial J Ribeiro, Sala 01, térreo",
    "phone": "(71) 99159-8001",
    "instagram": "",
    "website": ""
  },
  {
    "id": 6,
    "name": "Mini MIX",
    "category": "Minimercado",
    "group": "mercado",
    "hood": "santa-cruz",
    "address": "Rua São Pedro, 26, Loja",
    "phone": "(71) 9107-7454",
    "instagram": "",
    "website": ""
  },
  {
    "id": 261,
    "name": "N.G Materiais de Construção",
    "category": "Materiais de construção",
    "group": "casa",
    "hood": "nordeste-de-amaralina",
    "address": "Rua São Jorge, 65",
    "phone": "(71) 99644-9963",
    "instagram": "@ngmatconstru",
    "website": ""
  },
  {
    "id": 155,
    "name": "Nordeste Grife",
    "category": "Moda feminina, masculina e infantil",
    "group": "beleza",
    "hood": "nordeste-de-amaralina",
    "address": "Rua Reinaldo de Matos, 5",
    "phone": "(71) 99313-1676",
    "instagram": "@nordestegriffe",
    "website": ""
  },
  {
    "id": 259,
    "name": "Nossa Casa Materiais de Construção",
    "category": "Materiais de construção",
    "group": "casa",
    "hood": "santa-cruz",
    "address": "Rua Onze de Novembro, 707",
    "phone": "(71) 3347-4593",
    "instagram": "",
    "website": ""
  },
  {
    "id": 220,
    "name": "OrthoValle Odontologia Integrada",
    "category": "Clínica odontológica",
    "group": "saude",
    "hood": "vale-das-pedrinhas",
    "address": "Rua Padroeira do Brasil, 189",
    "phone": "(71) 99219-7805",
    "instagram": "",
    "website": ""
  },
  {
    "id": 26,
    "name": "Panificadora Andrade",
    "category": "Café e padaria",
    "group": "comer",
    "hood": "chapada-do-rio-vermelho",
    "address": "Rua Coreia do Sul, 297, térreo/loja",
    "phone": "(71) 9734-5760",
    "instagram": "",
    "website": ""
  },
  {
    "id": 157,
    "name": "Passo Firme Calçados",
    "category": "Calçados",
    "group": "beleza",
    "hood": "nordeste-de-amaralina",
    "address": "Av. Vale das Pedrinhas, 190",
    "phone": "(71) 3347-8798",
    "instagram": "",
    "website": ""
  },
  {
    "id": 201,
    "name": "Pastelaria do Malhado",
    "category": "Lanchonete e hambúrguer",
    "group": "comer",
    "hood": "nordeste-de-amaralina",
    "address": "Rua Alto da Alegria, 105",
    "phone": "(71) 99938-2890",
    "instagram": "@pastelariadomalhado",
    "website": ""
  },
  {
    "id": 205,
    "name": "Pereira Gás",
    "category": "Gás de cozinha",
    "group": "mercado",
    "hood": "nordeste-de-amaralina",
    "address": "Rua Emídio Pio",
    "phone": "(71) 99216-6896",
    "instagram": "@pereiragasofc",
    "website": ""
  },
  {
    "id": 208,
    "name": "Pizzaria das Meninas",
    "category": "Pizzaria",
    "group": "comer",
    "hood": "vale-das-pedrinhas",
    "address": "Rua Ipiranga, 101",
    "phone": "(71) 99197-3074",
    "instagram": "@pizzaria_dasmeninas",
    "website": ""
  },
  {
    "id": 322,
    "name": "Quatro Estações Bar e Pizzaria",
    "category": "Pizzaria",
    "group": "comer",
    "hood": "vale-das-pedrinhas",
    "address": "Av. Vale das Pedrinhas, 1330",
    "phone": "(71) 3347-3080",
    "instagram": "@quatroestacao_071",
    "website": ""
  },
  {
    "id": 49,
    "name": "RBB Materiais de Construção",
    "category": "Materiais de construção",
    "group": "casa",
    "hood": "vale-das-pedrinhas",
    "address": "Av. Vale das Pedrinhas, 81, Loja Térreo",
    "phone": "(71) 3431-4954",
    "instagram": "",
    "website": ""
  },
  {
    "id": 196,
    "name": "Reallense Pizzaria",
    "category": "Pizzaria",
    "group": "comer",
    "hood": "nordeste-de-amaralina",
    "address": "Rua Reinaldo de Matos, 102",
    "phone": "(71) 98841-2531",
    "instagram": "@reallensepizzaria",
    "website": ""
  },
  {
    "id": 273,
    "name": "Renata Vitoria Neris dos Santos — Restaurante",
    "category": "Restaurante e marmita",
    "group": "comer",
    "hood": "chapada-do-rio-vermelho",
    "address": "Rua Coreia do Sul, 95",
    "phone": "(71) 99178-9301",
    "instagram": "",
    "website": ""
  },
  {
    "id": 239,
    "name": "RM Smart Cell",
    "category": "Assistência técnica de celular e acessórios",
    "group": "servicos",
    "hood": "vale-das-pedrinhas",
    "address": "Rua Gilberto Maltez, 36",
    "phone": "(71) 99276-6776",
    "instagram": "@rmsmart_cell",
    "website": ""
  },
  {
    "id": 37,
    "name": "Rodrigues Mat para Construção",
    "category": "Materiais de construção",
    "group": "casa",
    "hood": "santa-cruz",
    "address": "Rua Onze de Novembro, 914, Loja 0001",
    "phone": "",
    "instagram": "",
    "website": ""
  },
  {
    "id": 326,
    "name": "Sabores Gourmet",
    "category": "Restaurante e marmita",
    "group": "comer",
    "hood": "nordeste-de-amaralina",
    "address": "R. Cristóvão Ferreira, 196",
    "phone": "(71) 98635-2051",
    "instagram": "",
    "website": ""
  },
  {
    "id": 92,
    "name": "Sales Cerealista Ltda",
    "category": "Minimercado",
    "group": "mercado",
    "hood": "nordeste-de-amaralina",
    "address": "Rua Reinaldo de Matos, 5, Ed. Centro Comercial NE Amaralina, Loja 02",
    "phone": "(71) 98208-1060",
    "instagram": "",
    "website": ""
  },
  {
    "id": 119,
    "name": "Santo Queijo Casa de Frios",
    "category": "Casa de frios",
    "group": "mercado",
    "hood": "vale-das-pedrinhas",
    "address": "Rua Padroeira do Brasil",
    "phone": "(71) 98763-2584",
    "instagram": "@santoqueijoba",
    "website": ""
  },
  {
    "id": 51,
    "name": "Shopping do Vale 20 & Mais",
    "category": "Loja de variedades",
    "group": "beleza",
    "hood": "vale-das-pedrinhas",
    "address": "Av. Vale das Pedrinhas, 151, ao lado da Tony Cosméticos",
    "phone": "(71) 99240-9394",
    "instagram": "@shoppingdovale20emais",
    "website": ""
  },
  {
    "id": 46,
    "name": "Shopping Santa Cruz",
    "category": "Centro comercial",
    "group": "servicos",
    "hood": "santa-cruz",
    "address": "Rua Onze de Novembro, 780, Santa Cruz",
    "phone": "",
    "instagram": "@shoppingsantacruz20emais",
    "website": ""
  },
  {
    "id": 265,
    "name": "SOS Lar — Depósito de Materiais de Construção e Bebidas",
    "category": "Depósito de materiais de construção e bebidas",
    "group": "mercado",
    "hood": "nordeste-de-amaralina",
    "address": "Rua Cristóvão Ferreira, 87",
    "phone": "(71) 98209-4716",
    "instagram": "",
    "website": ""
  },
  {
    "id": 202,
    "name": "SP Salgados",
    "category": "Outros",
    "group": "comer",
    "hood": "nordeste-de-amaralina",
    "address": "Rua Jorge de Barros",
    "phone": "(71) 98600-1991",
    "instagram": "@_spsalgados",
    "website": ""
  },
  {
    "id": 233,
    "name": "Studio Mavi",
    "category": "Salão de beleza",
    "group": "beleza",
    "hood": "nordeste-de-amaralina",
    "address": "2ª Travessa Serra Verde, 36 (próximo ao Olivep)",
    "phone": "(71) 98676-6855",
    "instagram": "@studiomaviii",
    "website": ""
  },
  {
    "id": 241,
    "name": "Studio Taina Souza",
    "category": "Salão de beleza",
    "group": "beleza",
    "hood": "nordeste-de-amaralina",
    "address": "Rua Reinaldo de Matos, 10 B, ap 101, 1º andar, final de linha (em frente à Escola Professor Bernardino Moreira)",
    "phone": "(71) 98248-9627",
    "instagram": "",
    "website": ""
  },
  {
    "id": 281,
    "name": "Suzane dos Santos Jesus — Bebidas",
    "category": "Comércio varejista de bebidas",
    "group": "mercado",
    "hood": "chapada-do-rio-vermelho",
    "address": "Rua Coreia do Sul, 215",
    "phone": "(71) 8120-3367",
    "instagram": "",
    "website": ""
  },
  {
    "id": 120,
    "name": "Tony Cosméticos",
    "category": "Cosméticos",
    "group": "beleza",
    "hood": "vale-das-pedrinhas",
    "address": "Av. Vale das Pedrinhas, 22",
    "phone": "(71) 98638-9597",
    "instagram": "",
    "website": ""
  },
  {
    "id": 222,
    "name": "Vital Dent Clínica Odontológica",
    "category": "Clínica odontológica",
    "group": "saude",
    "hood": "nordeste-de-amaralina",
    "address": "Rua Reinaldo de Matos, 7, 1º andar",
    "phone": "(71) 99212-3057",
    "instagram": "@vitaldentclinicaodontologic",
    "website": ""
  },
  {
    "id": 288,
    "name": "Wagno dos Santos Ribeiro (Variedades)",
    "category": "Loja de variedades",
    "group": "beleza",
    "hood": "vale-das-pedrinhas",
    "address": "Rua Raimundo Viana, 120",
    "phone": "(71) 98724-7895",
    "instagram": "",
    "website": ""
  },
  {
    "id": 145,
    "name": "White E Black Pizzaria",
    "category": "Pizzaria",
    "group": "comer",
    "hood": "santa-cruz",
    "address": "Rua Presidente Kennedy, 245, térreo",
    "phone": "(71) 98882-4990",
    "instagram": "",
    "website": ""
  },
  {
    "id": 215,
    "name": "Yakisoba Sotero",
    "category": "Comida japonesa",
    "group": "comer",
    "hood": "chapada-do-rio-vermelho",
    "address": "Travessa do Iraque, 119",
    "phone": "(71) 99266-5365",
    "instagram": "@yakisobasotero",
    "website": "https://www.ifood.com.br/delivery/salvador-ba/yakisoba-sotero-santa-cruz/87287d98-e44b-4d6d-8ca9-1ae516311ec1?UTM_Medium=share"
  },
  {
    "id": 195,
    "name": "Água Fácil — Indaiá / Milfontes",
    "category": "Água mineral",
    "group": "mercado",
    "hood": "nordeste-de-amaralina",
    "address": "Rua Ademário Pinheiro, 14",
    "phone": "(71) 98804-3316",
    "instagram": "",
    "website": ""
  },
  {
    "id": 309,
    "name": "7º Ofício de Registro Civil — Subdistrito de Amaralina",
    "category": "Cartório",
    "group": "servicos",
    "hood": "complexo",
    "address": "Av. Tancredo Neves, 1632, Lj 31, Ed. Salvador Trade Center, Caminho das Árvores",
    "phone": "(71) 3565-8886",
    "instagram": "@cartorioamaralina7",
    "website": ""
  },
  {
    "id": 304,
    "name": "6º Ofício de Registro de Imóveis — Zona de Amaralina",
    "category": "Cartório",
    "group": "casa",
    "hood": "complexo",
    "address": "Rua Dr. João Pondé, 378, Barra",
    "phone": "(71) 3011-9041",
    "instagram": "",
    "website": ""
  }
];

export const PLACES: readonly TerritoryPlace[] = [
  {
    "id": 116,
    "name": "Arena Esportiva Pé Preto",
    "type": "cultura",
    "kind": "arena esportiva",
    "hood": "nordeste-de-amaralina",
    "address": "Praça Pé Preto, Rua Nova República",
    "phone": "",
    "instagram": "",
    "website": "",
    "opportunity": ""
  },
  {
    "id": 2,
    "name": "Beco da Cultura",
    "type": "cultura",
    "kind": "cultura",
    "hood": "nordeste-de-amaralina",
    "address": "Entorno do CSU, Nordeste de Amaralina",
    "phone": "",
    "instagram": "",
    "website": "",
    "opportunity": ""
  },
  {
    "id": 69,
    "name": "Campo / Arena Dois Corações",
    "type": "cultura",
    "kind": "esporte",
    "hood": "nordeste-de-amaralina",
    "address": "",
    "phone": "",
    "instagram": "",
    "website": "",
    "opportunity": ""
  },
  {
    "id": 9,
    "name": "Campo Bariri",
    "type": "cultura",
    "kind": "esporte",
    "hood": "santa-cruz",
    "address": "Atrás do Parque da Cidade, Santa Cruz",
    "phone": "",
    "instagram": "",
    "website": "",
    "opportunity": ""
  },
  {
    "id": 70,
    "name": "Campo do Areal (Largo do Areal)",
    "type": "cultura",
    "kind": "esporte",
    "hood": "nordeste-de-amaralina",
    "address": "Largo do Areal",
    "phone": "",
    "instagram": "",
    "website": "",
    "opportunity": ""
  },
  {
    "id": 79,
    "name": "Campo do Natureza",
    "type": "cultura",
    "kind": "esporte",
    "hood": "nordeste-de-amaralina",
    "address": "",
    "phone": "",
    "instagram": "",
    "website": "",
    "opportunity": ""
  },
  {
    "id": 114,
    "name": "Campo do Vale das Pedrinhas",
    "type": "cultura",
    "kind": "campo de futebol",
    "hood": "vale-das-pedrinhas",
    "address": "",
    "phone": "",
    "instagram": "",
    "website": "",
    "opportunity": ""
  },
  {
    "id": 29,
    "name": "Distrito Kids",
    "type": "cultura",
    "kind": "lazer",
    "hood": "santa-cruz",
    "address": "Rua Onze de Novembro, 145",
    "phone": "",
    "instagram": "",
    "website": "",
    "opportunity": ""
  },
  {
    "id": 67,
    "name": "Instituto Quabales — Centro Cultural Quabales",
    "type": "cultura",
    "kind": "cultura",
    "hood": "nordeste-de-amaralina",
    "address": "Rua Aurelino Silva, 385",
    "phone": "",
    "instagram": "",
    "website": "",
    "opportunity": ""
  },
  {
    "id": 119,
    "name": "Núcleo da FDB — Nordeste de Amaralina",
    "type": "cultura",
    "kind": "núcleo de capoeira",
    "hood": "nordeste-de-amaralina",
    "address": "",
    "phone": "",
    "instagram": "",
    "website": "",
    "opportunity": ""
  },
  {
    "id": 131,
    "name": "Núcleo de Extensão da Escola de Dança da Funceb — Nordeste de Amaralina",
    "type": "cultura",
    "kind": "cultura",
    "hood": "nordeste-de-amaralina",
    "address": "Beco da Cultura, s/n (Centro Social Urbano)",
    "phone": "",
    "instagram": "",
    "website": "",
    "opportunity": ""
  },
  {
    "id": 117,
    "name": "Núcleo Esporte por Toda Parte — BCS Chapada do Rio Vermelho",
    "type": "cultura",
    "kind": "núcleo esportivo (EPTP)",
    "hood": "chapada-do-rio-vermelho",
    "address": "Base Comunitária de Segurança da Chapada do Rio Vermelho — Rua Coreia do Sul, s/n",
    "phone": "",
    "instagram": "",
    "website": "",
    "opportunity": ""
  },
  {
    "id": 115,
    "name": "Núcleo Esporte por Toda Parte — BCS Santa Cruz",
    "type": "cultura",
    "kind": "núcleo esportivo (EPTP)",
    "hood": "santa-cruz",
    "address": "Base Comunitária de Segurança de Santa Cruz — Rua do Futuro, 177",
    "phone": "",
    "instagram": "",
    "website": "",
    "opportunity": ""
  },
  {
    "id": 75,
    "name": "Núcleo Esporte por Toda Parte — CSU Nordeste de Amaralina",
    "type": "cultura",
    "kind": "esporte",
    "hood": "nordeste-de-amaralina",
    "address": "Rua Alto da Alegria, s/n, Beco da Cultura",
    "phone": "",
    "instagram": "",
    "website": "",
    "opportunity": ""
  },
  {
    "id": 118,
    "name": "Núcleo Esporte por Toda Parte — Escola Estadual Professora Clarice Pereira",
    "type": "cultura",
    "kind": "núcleo esportivo (EPTP)",
    "hood": "santa-cruz",
    "address": "Escola Estadual Professora Clarice Pereira — Rua do Futuro, 114",
    "phone": "",
    "instagram": "",
    "website": "",
    "opportunity": ""
  },
  {
    "id": 46,
    "name": "Núcleo NEOJIBA Nordeste de Amaralina",
    "type": "cultura",
    "kind": "cultura",
    "hood": "nordeste-de-amaralina",
    "address": "Centro Social Urbano – Beco da Cultura, s/n",
    "phone": "",
    "instagram": "",
    "website": "https://neojiba.org",
    "opportunity": "curso"
  },
  {
    "id": 10,
    "name": "Parque da Cidade Joventino Silva",
    "type": "cultura",
    "kind": "cultura",
    "hood": "complexo",
    "address": "Av. Antônio Carlos Magalhães, s/n",
    "phone": "(71) 3202-5664",
    "instagram": "@parquedacidade.salvador",
    "website": "https://parquedacidade.salvador.ba.gov.br",
    "opportunity": ""
  },
  {
    "id": 107,
    "name": "Praça Ana Sirone (Praça Anna Sironi)",
    "type": "cultura",
    "kind": "praça / lazer",
    "hood": "santa-cruz",
    "address": "Praça Ana Sirone",
    "phone": "",
    "instagram": "",
    "website": "",
    "opportunity": ""
  },
  {
    "id": 17,
    "name": "Praça Mico Preto",
    "type": "cultura",
    "kind": "praça / lazer",
    "hood": "vale-das-pedrinhas",
    "address": "",
    "phone": "",
    "instagram": "",
    "website": "",
    "opportunity": ""
  },
  {
    "id": 32,
    "name": "Associação Alecrim",
    "type": "educacao",
    "kind": "educação",
    "hood": "santa-cruz",
    "address": "Rua do Adeus, 52",
    "phone": "",
    "instagram": "",
    "website": "",
    "opportunity": ""
  },
  {
    "id": 62,
    "name": "CEEPSTI Carlos Corrêa de Menezes Santana (Colégio Estadual Carlos Santana)",
    "type": "educacao",
    "kind": "educação",
    "hood": "nordeste-de-amaralina",
    "address": "Rua Alto dos Coqueiros, 372",
    "phone": "",
    "instagram": "@ceepsti_cs2",
    "website": "",
    "opportunity": ""
  },
  {
    "id": 84,
    "name": "CEI Geração Eleita Kids",
    "type": "educacao",
    "kind": "escola / educação infantil",
    "hood": "vale-das-pedrinhas",
    "address": "Av. Vale das Pedrinhas, 537",
    "phone": "(71) 99198-3731",
    "instagram": "@ceigeracaoeleitakids",
    "website": "",
    "opportunity": ""
  },
  {
    "id": 130,
    "name": "Centro Estadual de Educação Profissional Carlos Corrêa de Menezes Sant'Anna",
    "type": "educacao",
    "kind": "educação",
    "hood": "nordeste-de-amaralina",
    "address": "Beco da Cultura, s/n",
    "phone": "(71) 99981-4150",
    "instagram": "",
    "website": "http://escolas.educacao.ba.gov.br/node/12057",
    "opportunity": ""
  },
  {
    "id": 89,
    "name": "Centro Municipal de Educação Infantil Vale das Pedrinhas (CMEI Vale das Pedrinhas)",
    "type": "educacao",
    "kind": "educação",
    "hood": "santa-cruz",
    "address": "Rua São Raimundo, 373, Santa Cruz",
    "phone": "(71) 3202-0136",
    "instagram": "",
    "website": "http://educacao3.salvador.ba.gov.br/escolas/cmeivalepedrinhas/",
    "opportunity": ""
  },
  {
    "id": 64,
    "name": "CMEI Dália de Menezes",
    "type": "educacao",
    "kind": "educação",
    "hood": "santa-cruz",
    "address": "Rua Nossa Senhora da Conceição",
    "phone": "",
    "instagram": "@cmeidalia",
    "website": "",
    "opportunity": ""
  },
  {
    "id": 60,
    "name": "Colégio Estadual Polivalente de Amaralina",
    "type": "educacao",
    "kind": "educação",
    "hood": "nordeste-de-amaralina",
    "address": "Rua Pará, 221",
    "phone": "(71) 3248-8325",
    "instagram": "",
    "website": "http://escolas.educacao.ba.gov.br/node/12149",
    "opportunity": ""
  },
  {
    "id": 56,
    "name": "Creche Coração da Mamãe",
    "type": "educacao",
    "kind": "educação",
    "hood": "nordeste-de-amaralina",
    "address": "Rua Alto da Alegria",
    "phone": "",
    "instagram": "",
    "website": "",
    "opportunity": ""
  },
  {
    "id": 47,
    "name": "Creche Escola Aprendendo com Jesus",
    "type": "educacao",
    "kind": "educação",
    "hood": "nordeste-de-amaralina",
    "address": "Rua Elenita, 41",
    "phone": "(71) 3240-0596",
    "instagram": "",
    "website": "",
    "opportunity": ""
  },
  {
    "id": 102,
    "name": "Escola Adventista de Amaralina",
    "type": "educacao",
    "kind": "escola",
    "hood": "nordeste-de-amaralina",
    "address": "Rua Mestre Bimba, 26",
    "phone": "(71) 3056-7693",
    "instagram": "@eaa.eadventista",
    "website": "http://amaralina.educacaoadventista.org.br/",
    "opportunity": ""
  },
  {
    "id": 6,
    "name": "Escola Estadual Professora Clarice Pereira (ex-General Dionísio Cerqueira)",
    "type": "educacao",
    "kind": "educação",
    "hood": "santa-cruz",
    "address": "Rua do Futuro, 114",
    "phone": "",
    "instagram": "",
    "website": "",
    "opportunity": ""
  },
  {
    "id": 40,
    "name": "Escola Geração Eleita",
    "type": "educacao",
    "kind": "educação",
    "hood": "vale-das-pedrinhas",
    "address": "Rua Raimundo Viana, 36",
    "phone": "(71) 3346-3544",
    "instagram": "",
    "website": "",
    "opportunity": ""
  },
  {
    "id": 63,
    "name": "Escola Isaura Ferreira",
    "type": "educacao",
    "kind": "educação",
    "hood": "santa-cruz",
    "address": "",
    "phone": "",
    "instagram": "",
    "website": "",
    "opportunity": ""
  },
  {
    "id": 15,
    "name": "Escola Municipal Artur de Sales",
    "type": "educacao",
    "kind": "educação",
    "hood": "santa-cruz",
    "address": "Rua Antônio Carlos Magalhães, 393",
    "phone": "(71) 3202-0127",
    "instagram": "",
    "website": "http://educacao3.salvador.ba.gov.br/escolas/emartur/",
    "opportunity": ""
  },
  {
    "id": 19,
    "name": "Escola Municipal Centro Social Neusa Nery",
    "type": "educacao",
    "kind": "educação",
    "hood": "santa-cruz",
    "address": "Rua Catargo, 44",
    "phone": "(71) 3202-0134",
    "instagram": "@escola_neusa_nery",
    "website": "",
    "opportunity": ""
  },
  {
    "id": 21,
    "name": "Escola Municipal Comunitária Cristo Redentor",
    "type": "educacao",
    "kind": "educação",
    "hood": "santa-cruz",
    "address": "Rua Doutor Antônio Cavalcante, 19",
    "phone": "(71) 3202-3205",
    "instagram": "",
    "website": "",
    "opportunity": ""
  },
  {
    "id": 16,
    "name": "Escola Municipal José Calazans Brandão da Silva",
    "type": "educacao",
    "kind": "educação",
    "hood": "santa-cruz",
    "address": "Rua do Futuro, s/n",
    "phone": "(71) 3202-0135",
    "instagram": "",
    "website": "",
    "opportunity": ""
  },
  {
    "id": 20,
    "name": "Escola Municipal Professora Anita Barbuda",
    "type": "educacao",
    "kind": "educação",
    "hood": "nordeste-de-amaralina",
    "address": "Rua São Policarpo, s/n",
    "phone": "(71) 3202-0117",
    "instagram": "",
    "website": "http://anitabarbuda.blogspot.com.br/",
    "opportunity": ""
  },
  {
    "id": 43,
    "name": "Escola Municipal Professora Gabriela Sá Pereira",
    "type": "educacao",
    "kind": "educação",
    "hood": "vale-das-pedrinhas",
    "address": "Rua Raimundo Viana, 34",
    "phone": "(71) 3611-3500",
    "instagram": "",
    "website": "",
    "opportunity": ""
  },
  {
    "id": 23,
    "name": "Escola Municipal Santo André",
    "type": "educacao",
    "kind": "educação",
    "hood": "santa-cruz",
    "address": "Rua Vinte e Seis de Abril, 133",
    "phone": "(71) 3345-9608",
    "instagram": "",
    "website": "",
    "opportunity": ""
  },
  {
    "id": 25,
    "name": "Escola Municipal Sociedade Beneficente Cultural de Amaralina",
    "type": "educacao",
    "kind": "educação",
    "hood": "santa-cruz",
    "address": "Rua 11 de Novembro, 406",
    "phone": "",
    "instagram": "",
    "website": "",
    "opportunity": ""
  },
  {
    "id": 22,
    "name": "Escola Municipal São Pedro Nolasco",
    "type": "educacao",
    "kind": "educação",
    "hood": "santa-cruz",
    "address": "Rua Doutor Benjamin Gonçalves, 248",
    "phone": "(71) 3202-3201",
    "instagram": "@escolamunicipalsaopedronolasco",
    "website": "",
    "opportunity": ""
  },
  {
    "id": 5,
    "name": "Escola Municipal Teodoro Sampaio",
    "type": "educacao",
    "kind": "educação",
    "hood": "santa-cruz",
    "address": "Rua Dr. Armando Colavolpe, 265",
    "phone": "(71) 3202-0130",
    "instagram": "",
    "website": "",
    "opportunity": ""
  },
  {
    "id": 24,
    "name": "Escola Municipal União Santa Cruz",
    "type": "educacao",
    "kind": "educação",
    "hood": "santa-cruz",
    "address": "Rua Doutor Armando Colavolpe, 42",
    "phone": "",
    "instagram": "",
    "website": "",
    "opportunity": ""
  },
  {
    "id": 8,
    "name": "Escola Municipal Vale das Pedrinhas / CMEI",
    "type": "educacao",
    "kind": "educação",
    "hood": "santa-cruz",
    "address": "Rua Vinte e Um de Agosto, 140",
    "phone": "(71) 3202-0128",
    "instagram": "",
    "website": "http://educacao3.salvador.ba.gov.br/escolas/empedrinhas/",
    "opportunity": ""
  },
  {
    "id": 61,
    "name": "Escola Municipal Zulmira Torres",
    "type": "educacao",
    "kind": "educação",
    "hood": "nordeste-de-amaralina",
    "address": "Beco da Cultura, 221",
    "phone": "(71) 3202-0103",
    "instagram": "",
    "website": "",
    "opportunity": ""
  },
  {
    "id": 132,
    "name": "Hospital Aliança",
    "type": "saude",
    "kind": "saúde",
    "hood": "santa-cruz",
    "address": "Av. Juracy Magalhães Júnior, 2096",
    "phone": "(71) 2108-5600",
    "instagram": "",
    "website": "http://www.hospitalalianca.com.br/",
    "opportunity": ""
  },
  {
    "id": 3,
    "name": "Multicentro de Saúde do Vale das Pedrinhas",
    "type": "saude",
    "kind": "saúde",
    "hood": "vale-das-pedrinhas",
    "address": "Av. Vale das Pedrinhas, s/n, Ala A",
    "phone": "(71) 4101-2106",
    "instagram": "",
    "website": "https://linktr.ee/multicentrovaledaspedrinhas",
    "opportunity": ""
  },
  {
    "id": 18,
    "name": "UBS Prof. Eduardo Araújo (UBS Vale das Pedrinhas)",
    "type": "saude",
    "kind": "saúde",
    "hood": "vale-das-pedrinhas",
    "address": "Av. Vale das Pedrinhas, s/n, Ala B",
    "phone": "(71) 2180-0254",
    "instagram": "",
    "website": "",
    "opportunity": ""
  },
  {
    "id": 4,
    "name": "Unidade Básica de Saúde Osvaldo Caldas Campos (UBS Santa Cruz)",
    "type": "saude",
    "kind": "saúde",
    "hood": "santa-cruz",
    "address": "Rua Dr. Armando Colavolpe, s/n",
    "phone": "(71) 3202-1663",
    "instagram": "@ubs.santacruz",
    "website": "",
    "opportunity": ""
  },
  {
    "id": 49,
    "name": "USF Menino Joel",
    "type": "saude",
    "kind": "saúde",
    "hood": "nordeste-de-amaralina",
    "address": "Rua Professora Avany Argolo, s/n",
    "phone": "(71) 99680-8920",
    "instagram": "",
    "website": "",
    "opportunity": ""
  },
  {
    "id": 45,
    "name": "USF Professor Sabino Silva",
    "type": "saude",
    "kind": "saúde",
    "hood": "nordeste-de-amaralina",
    "address": "Rua Reinaldo de Matos, s/n, final de linha",
    "phone": "(71) 3611-3536",
    "instagram": "",
    "website": "",
    "opportunity": ""
  },
  {
    "id": 27,
    "name": "28ª Delegacia Territorial — Nordeste de Amaralina",
    "type": "seguranca",
    "kind": "segurança",
    "hood": "santa-cruz",
    "address": "Rua São Pedro, 110",
    "phone": "",
    "instagram": "",
    "website": "",
    "opportunity": ""
  },
  {
    "id": 48,
    "name": "30º BPM — Nordeste de Amaralina (ex-40ª CIPM)",
    "type": "seguranca",
    "kind": "segurança",
    "hood": "nordeste-de-amaralina",
    "address": "Rua Bamboche, s/n, anexo à Escola Carlos Santana",
    "phone": "(71) 3116-3172",
    "instagram": "",
    "website": "",
    "opportunity": ""
  },
  {
    "id": 36,
    "name": "Base Comunitária de Segurança da Chapada do Rio Vermelho",
    "type": "seguranca",
    "kind": "segurança",
    "hood": "chapada-do-rio-vermelho",
    "address": "Rua Coreia do Sul, 474",
    "phone": "(71) 3117-7915",
    "instagram": "",
    "website": "",
    "opportunity": ""
  },
  {
    "id": 52,
    "name": "Base Comunitária de Segurança da Santa Cruz (BCS Santa Cruz)",
    "type": "seguranca",
    "kind": "segurança",
    "hood": "santa-cruz",
    "address": "Colégio Estadual General Dionísio Cerqueira, Rua do Futuro, 177, Santa Cruz",
    "phone": "",
    "instagram": "",
    "website": "",
    "opportunity": ""
  },
  {
    "id": 12,
    "name": "Associação de Moradores e Amigos da Chapada do Rio Vermelho",
    "type": "social",
    "kind": "projeto social",
    "hood": "chapada-do-rio-vermelho",
    "address": "2ª Travessa São Benedito",
    "phone": "",
    "instagram": "",
    "website": "",
    "opportunity": ""
  },
  {
    "id": 85,
    "name": "CAENA — Centro Avançado de Empreendedorismo do Nordeste de Amaralina",
    "type": "social",
    "kind": "educação / ONG",
    "hood": "santa-cruz",
    "address": "Rua Nossa Senhora da Conceição, Santa Cruz",
    "phone": "(71) 99385-5551",
    "instagram": "@projetocaena",
    "website": "https://caena.org.br/",
    "opportunity": "programa"
  },
  {
    "id": 53,
    "name": "CCS Parceria Cristo é Vida — Centro de Convivência Socioassistencial",
    "type": "social",
    "kind": "projeto social",
    "hood": "chapada-do-rio-vermelho",
    "address": "Rua Antônio Carlos Pedreira, 1",
    "phone": "(71) 99942-9627",
    "instagram": "",
    "website": "",
    "opportunity": "curso"
  },
  {
    "id": 126,
    "name": "Convivendo & Aprendendo — Unidade Nordeste de Amaralina",
    "type": "social",
    "kind": "centro de convivência / projeto social",
    "hood": "nordeste-de-amaralina",
    "address": "Rua Onze de Novembro, s/n, Térreo",
    "phone": "",
    "instagram": "",
    "website": "",
    "opportunity": ""
  },
  {
    "id": 125,
    "name": "CRAS Nordeste/Lucaia — Centro de Referência de Assistência Social",
    "type": "social",
    "kind": "assistência social",
    "hood": "complexo",
    "address": "Rua Lucaia, 68",
    "phone": "(71) 3202-2562",
    "instagram": "",
    "website": "",
    "opportunity": ""
  },
  {
    "id": 1,
    "name": "CSU — Centro Social Urbano do Nordeste de Amaralina",
    "type": "social",
    "kind": "assistência social",
    "hood": "nordeste-de-amaralina",
    "address": "Rua Alto da Alegria, s/n, Beco da Cultura",
    "phone": "",
    "instagram": "",
    "website": "",
    "opportunity": ""
  },
  {
    "id": 127,
    "name": "Projeto Aconchego",
    "type": "social",
    "kind": "projeto social",
    "hood": "chapada-do-rio-vermelho",
    "address": "Rua Coreia do Sul, 187",
    "phone": "",
    "instagram": "@proj_aconchego",
    "website": "",
    "opportunity": ""
  },
  {
    "id": 121,
    "name": "Projeto Elisna — Esporte, Lazer e Inclusão Social no Nordeste de Amaralina",
    "type": "social",
    "kind": "projeto social esportivo",
    "hood": "nordeste-de-amaralina",
    "address": "Centro Social Urbano (CSU) — Rua Alto da Alegria, s/n, Beco da Cultura",
    "phone": "",
    "instagram": "",
    "website": "",
    "opportunity": ""
  },
  {
    "id": 129,
    "name": "Projeto Social Alimentando Vidas",
    "type": "social",
    "kind": "projeto social",
    "hood": "complexo",
    "address": "Rua Antenor Ferreira, nº 95E, Complexo do Nordeste de Amaralina",
    "phone": "(71) 99270-0775",
    "instagram": "",
    "website": "",
    "opportunity": ""
  },
  {
    "id": 41,
    "name": "Estação BRT Pedrinhas",
    "type": "transporte",
    "kind": "transporte",
    "hood": "vale-das-pedrinhas",
    "address": "Av. Antônio Carlos Magalhães, em frente à entrada do Vale das Pedrinhas",
    "phone": "(71) 4020-1550",
    "instagram": "",
    "website": "https://www.brtsalvador.com.br/",
    "opportunity": ""
  },
  {
    "id": 59,
    "name": "Final de Linha da Santa Cruz",
    "type": "transporte",
    "kind": "transporte / terminal de ônibus",
    "hood": "santa-cruz",
    "address": "Rua Onze de Novembro, final de linha",
    "phone": "",
    "instagram": "",
    "website": "",
    "opportunity": ""
  },
  {
    "id": 57,
    "name": "Final de Linha do Nordeste de Amaralina",
    "type": "transporte",
    "kind": "transporte / terminal de ônibus",
    "hood": "nordeste-de-amaralina",
    "address": "Rua Reinaldo de Matos, final de linha",
    "phone": "",
    "instagram": "",
    "website": "",
    "opportunity": ""
  },
  {
    "id": 55,
    "name": "Final de Linha do Vale das Pedrinhas",
    "type": "transporte",
    "kind": "transporte / terminal de ônibus",
    "hood": "vale-das-pedrinhas",
    "address": "Final de linha, Vale das Pedrinhas",
    "phone": "",
    "instagram": "",
    "website": "",
    "opportunity": ""
  }
];

export const BUS_LINES: readonly TerritoryBusLine[] = [
  {
    "id": 93,
    "code": "0140",
    "route": "Lapa x Rio Vermelho / Nordeste",
    "hood": "nordeste-de-amaralina"
  },
  {
    "id": 90,
    "code": "0708",
    "route": "Lapa x Nordeste de Amaralina",
    "hood": "nordeste-de-amaralina"
  },
  {
    "id": 91,
    "code": "0708-02",
    "route": "Nordeste de Amaralina x Lapa",
    "hood": "nordeste-de-amaralina"
  },
  {
    "id": 71,
    "code": "0710",
    "route": "Santa Cruz x Aquidabã / Barroquinha",
    "hood": "santa-cruz"
  },
  {
    "id": 76,
    "code": "0713",
    "route": "Ribeira x Santa Cruz",
    "hood": "santa-cruz"
  },
  {
    "id": 73,
    "code": "0718-02",
    "route": "Vale das Pedrinhas x Estação BRT Pedrinhas",
    "hood": "vale-das-pedrinhas"
  },
  {
    "id": 96,
    "code": "0720",
    "route": "Vale das Pedrinhas x Vila Rui Barbosa",
    "hood": "vale-das-pedrinhas"
  },
  {
    "id": 92,
    "code": "0728",
    "route": "Nordeste de Amaralina x Ribeira",
    "hood": "nordeste-de-amaralina"
  },
  {
    "id": 94,
    "code": "1320",
    "route": "Nordeste x Pau da Lima",
    "hood": "nordeste-de-amaralina"
  },
  {
    "id": 95,
    "code": "1320-01",
    "route": "Pau da Lima x Nordeste de Amaralina",
    "hood": "nordeste-de-amaralina"
  },
  {
    "id": 97,
    "code": "B4 do BRT",
    "route": "Estação Pituba x Estação Lapa",
    "hood": "vale-das-pedrinhas"
  },
  {
    "id": 98,
    "code": "B5 do BRT",
    "route": "Estação Rodoviária x Estação Lapa",
    "hood": "vale-das-pedrinhas"
  }
];
