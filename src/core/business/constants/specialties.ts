/**
 * SSOT: Sugestões de especialidades por categoria
 * 
 * Este é o ÚNICO lugar onde sugestões de especialidades são definidas.
 * Usado em:
 * - SpecialtiesEditor (componente de edição)
 * - Qualquer outro lugar que precise sugerir especialidades
 * 
 * REGRA: Nunca duplicar estas definições em outro arquivo!
 */

export const SPECIALTY_SUGGESTIONS: Readonly<Record<string, readonly string[]>> = {
  restaurante: [
    "Moqueca", "Acarajé", "Vatapá", "Caruru", "Bobó de Camarão",
    "Feijoada", "Churrasco", "Pizza", "Sushi", "Massas",
    "Comida Caseira", "Frutos do Mar", "Carnes", "Vegetariano", "Vegano",
    "Comida Baiana", "Comida Nordestina", "Comida Italiana", "Comida Japonesa",
    "Hambúrguer", "Tapioca", "Crepe", "Saladas", "Sopas"
  ],
  padaria: [
    "Pão Francês", "Pão de Forma", "Bolo", "Torta", "Salgados",
    "Doces", "Café", "Sanduíches", "Croissant", "Pão de Queijo",
    "Pão Integral", "Pão de Fermentação Natural", "Broa", "Biscoitos",
    "Empadas", "Quiches", "Folhados", "Sonho", "Coxinha"
  ],
  farmacia: [
    "Manipulação", "Dermocosméticos", "Homeopatia", "Perfumaria",
    "Medicamentos Genéricos", "Suplementos", "Ortopedia", "Vacinas",
    "Fitoterapia", "Produtos Naturais", "Fraldas", "Nutrição",
    "Medição de Pressão", "Aplicação de Injeções", "Testes Rápidos"
  ],
  salao: [
    "Corte Feminino", "Corte Masculino", "Coloração", "Mechas",
    "Escova", "Manicure", "Pedicure", "Depilação", "Maquiagem",
    "Penteados", "Tratamentos Capilares", "Alisamento", "Progressiva",
    "Design de Sobrancelhas", "Alongamento de Cílios", "Massagem"
  ],
  academia: [
    "Musculação", "Crossfit", "Pilates", "Yoga", "Spinning",
    "Funcional", "Boxe", "Natação", "Dança", "Personal Trainer",
    "Zumba", "Jump", "Muay Thai", "Jiu-Jitsu", "Alongamento",
    "Avaliação Física", "Nutrição Esportiva", "Hidroginástica"
  ],
  petshop: [
    "Banho e Tosa", "Veterinário", "Ração", "Acessórios",
    "Vacinas", "Hospedagem", "Adestramento", "Grooming",
    "Consultas", "Cirurgias", "Exames", "Medicamentos",
    "Brinquedos", "Camas", "Coleiras", "Transporte"
  ],
  mercado: [
    "Hortifruti", "Açougue", "Padaria", "Frios e Laticínios",
    "Bebidas", "Limpeza", "Higiene", "Congelados",
    "Mercearia", "Produtos Orgânicos", "Produtos Naturais"
  ],
  loja: [
    "Roupas Femininas", "Roupas Masculinas", "Roupas Infantis",
    "Calçados", "Acessórios", "Bolsas", "Joias", "Relógios",
    "Óculos", "Perfumes", "Cosméticos", "Eletrônicos"
  ],
  clinica: [
    "Clínica Geral", "Pediatria", "Ginecologia", "Cardiologia",
    "Dermatologia", "Ortopedia", "Oftalmologia", "Odontologia",
    "Psicologia", "Fisioterapia", "Nutrição", "Exames"
  ],
  automovel: [
    "Mecânica", "Elétrica", "Funilaria", "Pintura",
    "Alinhamento", "Balanceamento", "Troca de Óleo", "Revisão",
    "Ar Condicionado", "Som Automotivo", "Insulfilm", "Lavagem"
  ],
} as const;

/**
 * Normalizacao da lista de especialidades (onda33). Especialidade e tag
 * de texto livre digitada pela empresa (nao ha catalogo de ids): a lista
 * gravada pode trazer duplicadas por caixa/espacos/acentos ("Acarajé",
 * " acaraje ") e entradas vazias. Comparar `specialties.includes(s)`
 * exato fazia a sugestao ja adicionada continuar oferecida (clicar
 * duplicava a tag), a duplicidade digitada passar e o vazio contar no
 * limite/renderizar selo em branco. A chave de deduplicacao ignora caixa,
 * espacos e acentos (NFD); a forma exibida e a primeira declarada, com
 * trim, na ordem de primeira aparicao.
 */
const specialtyDedupeKey = (value: string): string =>
  value
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

export const normalizeSpecialties = (
  specialties: readonly string[],
): string[] => {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const entry of specialties) {
    const trimmed = entry.trim();
    if (!trimmed) continue;
    const key = specialtyDedupeKey(trimmed);
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(trimmed);
  }
  return result;
};

export const hasSpecialty = (
  specialties: readonly string[],
  candidate: string,
): boolean => {
  const key = specialtyDedupeKey(candidate);
  if (!key) return false;
  return normalizeSpecialties(specialties).some(
    (s) => specialtyDedupeKey(s) === key,
  );
};

// Helper functions
export const getSpecialtySuggestions = (category: string): readonly string[] => {
  const entry = Object.entries(SPECIALTY_SUGGESTIONS).find(([key]) => key === category);
  return entry?.[1] ?? [];
};

export const hasSpecialtySuggestions = (category: string): boolean => {
  return category in SPECIALTY_SUGGESTIONS;
};

export const getAllCategories = (): string[] => {
  return Object.keys(SPECIALTY_SUGGESTIONS);
};

// Type helper para categorias válidas
export type SpecialtyCategory = keyof typeof SPECIALTY_SUGGESTIONS;
