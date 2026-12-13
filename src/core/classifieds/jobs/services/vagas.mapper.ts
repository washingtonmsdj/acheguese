/**
 * Mapper puro vagas/candidaturas (banco -> domínio), fail-closed.
 * Status ausente/desconhecido NUNCA vira "published": cai para "draft"
 * (não pública, não candidatável). Destaque pago desconhecido vira "none",
 * canal desconhecido vira "internal" (sem link externo inventado) e
 * salário negativo/NaN/Infinity some em vez de ser exibido.
 *
 * Fusão onda 12 (lanes classificados x vagas): este é o mapper ÚNICO do
 * VagasService. Salário, quantidade e expiração NÃO são saneados aqui com
 * regra própria: delegam pros contratos únicos de vagaSalary.ts (centavos
 * inteiros >= 0, faixa invertida descarta o max, texto com trim/teto) e
 * vagaQuantityExpiry.ts (quantidade inteira >= 1, expiração válida ou
 * ausência, URL de candidatura http/https ou ausência — onda 14,
 * textos livres com trim e teto — onda 18) e vagaEnums.ts
 * (contrato/modalidade/nivel canonizados pro ENUM vigente — onda 22;
 * status/urgencia/highlight_type/application_channel idem — onda 23;
 * salary_mode convergido da copia local SALARY_MODES — onda 24)
 * — os mesmos que o
 * AdminVagasService usa. A escrita usa
 * assertValidVagaWrite/mergeVagaSalaryWrite daqui, com a regra de
 * quantidade delegada a assertValidVagasQuantidade (implementação única).
 */
import type { Candidatura, Vaga } from "../types/vagas.types";
import {
  sanitizeSalarioTexto,
  sanitizeSalaryCents,
  sanitizeSalaryRange,
} from "./vagaSalary";
import {
  assertValidVagaApplicationChannel,
  assertValidVagaContrato,
  assertValidVagaHighlightType,
  assertValidVagaModalidade,
  assertValidVagaNivel,
  assertValidVagaSalaryMode,
  assertValidVagaStatus,
  assertValidVagaUrgencia,
  normalizeVagaApplicationChannel,
  normalizeVagaContrato,
  normalizeVagaHighlightType,
  normalizeVagaModalidade,
  normalizeVagaNivel,
  normalizeVagaSalaryMode,
  normalizeVagaStatus,
  normalizeVagaUrgencia,
} from "./vagaEnums";
import {
  assertValidVagaApplicationUrl,
  assertValidVagaContactEmail,
  assertValidVagaContactPhone,
  assertValidVagaImageUrl,
  assertValidVagaOptionalText,
  assertValidVagaRequiredText,
  assertValidVagaSlug,
  assertValidVagaStringList,
  assertValidVagasQuantidade,
  sanitizeExpiresAt,
  sanitizeRequiredVagaDate,
  sanitizeVagaContactEmail,
  sanitizeVagaContactPhone,
  sanitizeVagaOptionalText,
  sanitizeVagaRequiredText,
  sanitizeStringList,
  sanitizeVagaDate,
  sanitizeVagaHttpUrl,
  sanitizeVagaSlug,
  sanitizeVagasQuantidade,
  VAGA_DESCRICAO_MAX_LENGTH,
  VAGA_INSTRUCOES_MAX_LENGTH,
  VAGA_JORNADA_MAX_LENGTH,
  VAGA_MENSAGEM_MAX_LENGTH,
  VAGA_BAIRRO_NOME_MAX_LENGTH,
  VAGA_CATEGORIA_MAX_LENGTH,
  VAGA_EMPRESA_NOME_MAX_LENGTH,
  VAGA_META_DESCRIPTION_MAX_LENGTH,
  VAGA_META_TITLE_MAX_LENGTH,
  VAGA_RESPOSTA_MAX_LENGTH,
  VAGA_SUBCATEGORIA_MAX_LENGTH,
  VAGA_RESUMO_MAX_LENGTH,
  VAGA_TITULO_MAX_LENGTH,
} from "./vagaQuantityExpiry";

const CANDIDATURA_STATUSES = ["pending","viewed","shortlisted","rejected","hired"] as const;

function countOr(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) && value >= fallback
    ? Math.floor(value)
    : fallback;
}

function candidaturaStatus(value: unknown): Candidatura["status"] {
  // Sem fallback: "pending" ressuscitaria candidatura encerrada e
  // "rejected" inventaria recusa. Estado desconhecido é erro explícito,
  // mesmo contrato de mapStatus dos classificados.
  if (
    typeof value !== "string" ||
    !(CANDIDATURA_STATUSES as readonly string[]).includes(value)
  ) {
    throw new Error(`Candidatura status is invalid: ${String(value)}`);
  }
  return value as Candidatura["status"];
}

/**
 * Escrita fail-closed (mesmo padrão do preço do classificado, onda 5):
 * salário negativo/NaN/Infinity ou faixa invertida e quantidade
 * zero/negativa/fracionária não gravam — a leitura só neutralizava
 * depois do dado sujo persistido. Ausente/null segue válido (a combinar).
 * Update parcial com um lado só não compara faixa (sem leitura prévia).
 */
export type VagaSalaryWrite = {
  salaryMode?: Vaga["salaryMode"] | null;
  salarioMin?: number | null;
  salarioMax?: number | null;
  vagasQuantidade?: number | null;
  applicationUrl?: string | null;
  applicationWhatsapp?: string | null;
  applicationEmail?: string | null;
  applicationPhone?: string | null;
  empresaLogoUrl?: string | null;
  ogImageUrl?: string | null;
  empresaNome?: string | null;
  categoria?: string | null;
  subcategoria?: string | null;
  contrato?: string | null;
  modalidade?: string | null;
  nivel?: string | null;
  status?: string | null;
  urgencia?: string | null;
  highlightType?: string | null;
  applicationChannel?: string | null;
  metaTitle?: string | null;
  metaDescription?: string | null;
  slug?: string | null;
  titulo?: string | null;
  descricao?: string | null;
  resumo?: string | null;
  jornadaDescricao?: string | null;
  applicationInstructions?: string | null;
  tags?: string[] | null;
  beneficios?: string[] | null;
  requisitos?: string[] | null;
  diferenciais?: string[] | null;
  responsabilidades?: string[] | null;
};

export function assertValidVagaWrite(
  input: VagaSalaryWrite,
  options: { completeSalary?: boolean } = {},
): void {
  // Modo salarial (onda 24): portao unico de vagaEnums — ate a
  // onda 23 era a copia local SALARY_MODES deste arquivo; o
  // conjunto e o do ENUM vaga_salary_mode vigente e presente
  // fora dele recusa em PT antes de gravar, como os demais enums.
  assertValidVagaSalaryMode(input.salaryMode);
  for (const [campo, valor] of [
    ["salarioMin", input.salarioMin],
    ["salarioMax", input.salarioMax],
  ] as const) {
    if (valor === undefined || valor === null) continue;
    if (!Number.isFinite(valor) || valor < 0) {
      throw new Error(`Salario da vaga e invalido (${campo}).`);
    }
  }
  if (
    input.salarioMin !== undefined && input.salarioMin !== null &&
    input.salarioMax !== undefined && input.salarioMax !== null &&
    input.salarioMin > input.salarioMax
  ) {
    throw new Error("Faixa salarial da vaga e invalida (minimo maior que maximo).");
  }
  // Quantidade: regra única de vagaQuantityExpiry (mesma mensagem).
  assertValidVagasQuantidade(input.vagasQuantidade);
  // Link de candidatura (onda 14): presente precisa ser URL http/https
  // completa — esquema nao-http/sem esquema/credencial nao gravam.
  assertValidVagaApplicationUrl(input.applicationUrl);
  // URLs de imagem (onda 15): logo e imagem de compartilhamento seguem
  // o mesmo contrato http/https — presente suja nao grava.
  // Canais de contato (onda 17): WhatsApp/telefone precisam ser
  // telefone brasileiro valido e o e-mail precisa ter formato —
  // presente sujo nao grava (a leitura descartaria em silencio).
  assertValidVagaContactPhone(input.applicationWhatsapp, "WhatsApp de candidatura");
  assertValidVagaContactPhone(input.applicationPhone, "Telefone de candidatura");
  assertValidVagaContactEmail(input.applicationEmail);
  assertValidVagaImageUrl(input.empresaLogoUrl, "Logo da empresa");
  assertValidVagaImageUrl(input.ogImageUrl, "Imagem de compartilhamento");
  // Textos livres (onda 18): titulo/descricao presentes nao podem ser
  // branco nem passar do teto do formulario; resumo/jornada/instrucoes
  // presentes nao passam do teto — gigante nao grava (a leitura
  // cortaria em silencio e o banco nao tinha CHECK nenhuma).
  assertValidVagaRequiredText(input.titulo, "O titulo da vaga", VAGA_TITULO_MAX_LENGTH);
  assertValidVagaRequiredText(input.descricao, "A descricao da vaga", VAGA_DESCRICAO_MAX_LENGTH);
  assertValidVagaOptionalText(input.resumo, "O resumo da vaga", VAGA_RESUMO_MAX_LENGTH);
  assertValidVagaOptionalText(input.jornadaDescricao, "A descricao da jornada da vaga", VAGA_JORNADA_MAX_LENGTH);
  assertValidVagaOptionalText(input.applicationInstructions, "As instrucoes de candidatura da vaga", VAGA_INSTRUCOES_MAX_LENGTH);
  // Textos de SEO (onda 19): meta titulo/descricao presentes nao
  // passam dos tetos que a propria tela de SEO do app exibe (60/160)
  // — gigante nao grava (a leitura cortaria em silencio e o banco
  // nao tinha CHECK nenhuma).
  // Identidade/classificacao (onda 20): nome da empresa e categoria
  // presentes nao podem ser branco nem passar do teto do formulario
  // (100); subcategoria presente nao passa do teto — gigante nao
  // grava (a leitura cortaria em silencio e o banco nao tinha CHECK
  // nenhuma). O conjunto fechado de categorias (VAGA_CATEGORIAS) NAO
  // e imposto aqui: ha legado fora dele ("servicos" nas seeds/testes)
  // — fechar o conjunto e decisao de produto/dados, registrada.
  assertValidVagaRequiredText(input.empresaNome, "O nome da empresa da vaga", VAGA_EMPRESA_NOME_MAX_LENGTH);
  assertValidVagaRequiredText(input.categoria, "A categoria da vaga", VAGA_CATEGORIA_MAX_LENGTH);
  assertValidVagaOptionalText(input.subcategoria, "A subcategoria da vaga", VAGA_SUBCATEGORIA_MAX_LENGTH);
  assertValidVagaOptionalText(input.metaTitle, "O meta titulo da vaga", VAGA_META_TITLE_MAX_LENGTH);
  assertValidVagaOptionalText(input.metaDescription, "A meta descricao da vaga", VAGA_META_DESCRIPTION_MAX_LENGTH);
  // Slug (onda 21): presente precisa estar no formato/teto do
  // gerador — maiuscula, espaco, acento, hifen na ponta e gigante
  // nao gravam (a leitura descartaria em silencio e o detalhe por
  // slug nao acharia a vaga; o banco nao tinha CHECK nenhuma).
  assertValidVagaSlug(input.slug);
  // Enums de classificacao (onda 22): contrato/modalidade/nivel
  // presentes precisam canonizar pro conjunto do ENUM vigente
  // (vagaEnums) — a forma de exibicao que o formulario oferece
  // ("Temporário", "Presencial", "Júnior") nao e valor do ENUM e
  // o banco recusava com erro cru; aqui recusa em PT antes de
  // gravar e o servico grava o canonico.
  assertValidVagaContrato(input.contrato);
  assertValidVagaModalidade(input.modalidade);
  assertValidVagaNivel(input.nivel);
  // Enums de ciclo de vida/destaque/canal (onda 23): status,
  // urgencia, highlightType e applicationChannel presentes
  // precisam estar no conjunto do ENUM vigente (vagaEnums) —
  // ate a onda 22 o portao nem conhecia os quatro campos e
  // create/update gravavam o valor cru; fora do conjunto, o
  // banco recusava com erro cru (ex.: status legado 'ativa').
  assertValidVagaStatus(input.status);
  assertValidVagaUrgencia(input.urgencia);
  assertValidVagaHighlightType(input.highlightType);
  assertValidVagaApplicationChannel(input.applicationChannel);
  // Listas de textos (onda 30): tags/beneficios/requisitos/
  // diferenciais/responsabilidades nem existiam neste portao e
  // create/update gravavam crus — nao-array quebrava no tipo da
  // coluna com erro cru e item nao-string/vazio/duplicado/gigante
  // persistia (a leitura da onda 13 descartava parte em silencio).
  // Presente precisa ser array de strings com item dentro do teto;
  // a gravacao usa sanitizeStringList nos dois caminhos.
  assertValidVagaStringList(input.tags, "tags");
  assertValidVagaStringList(input.beneficios, "beneficios");
  assertValidVagaStringList(input.requisitos, "requisitos");
  assertValidVagaStringList(input.diferenciais, "diferenciais");
  assertValidVagaStringList(input.responsabilidades, "responsabilidades");
  // Coerência modo x salário só com o estado completo (create ou update
  // já fundido com o gravado): "fixed"/"range" sem salário exibia
  // "A combinar" mas entrava no filtro "com salário"; "a_combinar" com
  // salário gravado idem pelo salario_min. Parcial não julga sozinho.
  if (options.completeSalary) {
    const mode = input.salaryMode ?? "a_combinar";
    const hasMin = input.salarioMin !== undefined && input.salarioMin !== null;
    const hasMax = input.salarioMax !== undefined && input.salarioMax !== null;
    if (mode === "fixed" && !hasMin) {
      throw new Error("Vaga com salario fixo exige salario informado.");
    }
    if (mode === "fixed" && hasMax && input.salarioMax !== input.salarioMin) {
      throw new Error("Vaga com salario fixo exige minimo igual ao maximo.");
    }
    if (mode === "range" && (!hasMin || !hasMax)) {
      throw new Error("Vaga com faixa salarial exige minimo e maximo.");
    }
    if (mode === "a_combinar" && (hasMin || hasMax)) {
      throw new Error("Vaga a combinar nao grava salario; informe o modo salarial.");
    }
  }
}

/**
 * Update parcial de salário fundido com o gravado: um lado só da faixa
 * compara contra o outro lado persistido (min novo > max gravado não
 * grava) e o modo efetivo tem que fechar com o salário efetivo.
 * Trocar para "a_combinar" sem tocar nos valores limpa o salário
 * gravado, senão o filtro "com salário" seguiria casando.
 */
export function mergeVagaSalaryWrite(
  current: { salary_mode?: unknown; salario_min?: unknown; salario_max?: unknown },
  updates: VagaSalaryWrite,
): Required<Pick<VagaSalaryWrite, "salaryMode" | "salarioMin" | "salarioMax">> {
  const clearing = (updates.salaryMode === "a_combinar" || updates.salaryMode === null) &&
    updates.salarioMin === undefined && updates.salarioMax === undefined;
  const effective = {
    salaryMode: updates.salaryMode !== undefined
      ? updates.salaryMode ?? "a_combinar"
      : normalizeVagaSalaryMode(current.salary_mode) ?? "a_combinar",
    salarioMin: clearing ? null
      : updates.salarioMin !== undefined ? updates.salarioMin
      : sanitizeSalaryCents(current.salario_min) ?? null,
    salarioMax: clearing ? null
      : updates.salarioMax !== undefined ? updates.salarioMax
      : sanitizeSalaryCents(current.salario_max) ?? null,
  };
  assertValidVagaWrite(effective, { completeSalary: true });
  return effective;
}

export type VagaRowLike = Record<string, unknown>;
export type CandidaturaRowLike = Record<string, unknown>;

export function mapRowToVaga(row: VagaRowLike): Vaga {
  const raw = row as Record<string, unknown>;
  return {
    // Identificação (onda 21: slug com formato e teto na leitura —
    // String(...) cru virava "123"/"[object Object]" e qualquer
    // lixo com espaco/maiuscula/acento virava a URL canonica da
    // vaga; slug sujo vira "" — a ausencia que o mapper ja usava
    // pra slug faltante — nunca texto inventado de outro tipo)
    id: String(raw.id ?? ''),
    slug: sanitizeVagaSlug(raw.slug) ?? '',

    // Dados (onda 18: textos livres com trim e teto na leitura —
    // String(...) cru virava "123"/"[object Object]" e string gigante
    // renderizava inteira; resumo so com typeof, sem trim nem teto)
    titulo: sanitizeVagaRequiredText(raw.titulo, VAGA_TITULO_MAX_LENGTH),
    descricao: sanitizeVagaRequiredText(raw.descricao, VAGA_DESCRICAO_MAX_LENGTH),
    resumo: sanitizeVagaOptionalText(raw.resumo, VAGA_RESUMO_MAX_LENGTH),

    // Empresa (onda 20: nome com trim e teto na leitura — String(...)
    // cru virava "123"/"[object Object]" e string gigante renderizava
    // inteira no card e no detalhe)
    empresaNome: sanitizeVagaRequiredText(raw.empresa_nome ?? raw.empresa, VAGA_EMPRESA_NOME_MAX_LENGTH),
    empresaLogoUrl: sanitizeVagaHttpUrl(raw.empresa_logo_url),
    empresaId: typeof raw.empresa_id === 'string' ? raw.empresa_id : undefined,
    ownerProfileId: String(raw.owner_profile_id ?? ''),

    // Localização (onda 20: bairro_nome com trim e teto — so typeof
    // string deixava branco virar nome e gigante renderizar inteiro)
    locationId: String(raw.location_id ?? ''),
    bairroId: typeof raw.bairro_id === 'string' ? raw.bairro_id : undefined,
    bairroNome: sanitizeVagaOptionalText(raw.bairro_nome, VAGA_BAIRRO_NOME_MAX_LENGTH),

    // Classificação (onda 20: categoria com trim e teto; subcategoria
    // idem como opcional — branco vira ausencia)
    categoria: sanitizeVagaRequiredText(raw.categoria, VAGA_CATEGORIA_MAX_LENGTH),
    subcategoria: sanitizeVagaOptionalText(raw.subcategoria, VAGA_SUBCATEGORIA_MAX_LENGTH),
    // Classificacao (onda 22: canonizacao unica de vagaEnums —
    // forma legada/de exibicao vira o canonico do ENUM vigente;
    // desconhecido cai no mesmo fallback do admin: 'CLT',
    // 'presencial', 'junior' — antes a leitura passava a forma
    // legada adiante e o fallback de nivel divergia: 'Pleno')
    contrato: normalizeVagaContrato(raw.contrato) ?? 'CLT',
    modalidade: normalizeVagaModalidade(raw.modalidade) ?? 'presencial',
    nivel: normalizeVagaNivel(raw.nivel) ?? 'junior',
    tags: sanitizeStringList(raw.tags),

    // Remuneração (contrato único de vagaSalary: centavos inteiros >= 0,
    // faixa invertida descarta o max, texto com trim/vazio-ausência/teto;
    // onda 24: modo salarial canonizado pela implementacao unica de
    // vagaEnums — desconhecido cai pra 'a_combinar', o fallback de
    // sempre; antes era a copia local SALARY_MODES)
    salaryMode: normalizeVagaSalaryMode(raw.salary_mode) ?? 'a_combinar',
    ...sanitizeSalaryRange(raw.salario_min, raw.salario_max),
    salarioTexto: sanitizeSalarioTexto(raw.salario_texto),
    beneficios: sanitizeStringList(raw.beneficios),

    // Detalhes
    requisitos: sanitizeStringList(raw.requisitos),
    diferenciais: sanitizeStringList(raw.diferenciais),
    responsabilidades: sanitizeStringList(raw.responsabilidades),
    jornadaDescricao: sanitizeVagaOptionalText(raw.jornada_descricao, VAGA_JORNADA_MAX_LENGTH),

    // Candidatura (onda 23: canal canonizado pela implementacao
    // unica de vagaEnums — desconhecido vira 'internal', sem link
    // externo inventado; antes era a copia local CHANNELS)
    applicationChannel: normalizeVagaApplicationChannel(raw.application_channel) ?? 'internal',
    applicationUrl: sanitizeVagaHttpUrl(raw.application_url),
    applicationWhatsapp: sanitizeVagaContactPhone(raw.application_whatsapp),
    applicationEmail: sanitizeVagaContactEmail(raw.application_email),
    applicationPhone: sanitizeVagaContactPhone(raw.application_phone),
    applicationInstructions: sanitizeVagaOptionalText(raw.application_instructions, VAGA_INSTRUCOES_MAX_LENGTH),

    // Controle (onda 23: status/urgencia/highlight canonizados
    // pela implementacao unica de vagaEnums, mesmos fallbacks de
    // sempre — status desconhecido NUNCA vira 'published': cai
    // pra 'draft'; urgencia desconhecida vira 'normal'; destaque
    // desconhecido vira 'none')
    status: normalizeVagaStatus(raw.status) ?? 'draft',
    urgencia: normalizeVagaUrgencia(raw.urgencia) ?? 'normal',
    highlightType: normalizeVagaHighlightType(raw.highlight_type) ?? 'none',
    vagasQuantidade: sanitizeVagasQuantidade(raw.vagas_quantidade),

    // Datas (onda 13: contrato unico de vagaQuantityExpiry — opcional
    // invalida vira ausencia, obrigatoria invalida usa a irma valida da
    // linha e nunca "agora"/Invalid Date)
    createdAt: sanitizeRequiredVagaDate(raw.created_at, raw.updated_at, raw.published_at),
    updatedAt: sanitizeRequiredVagaDate(raw.updated_at, raw.created_at),
    publishedAt: sanitizeVagaDate(raw.published_at),
    expiresAt: sanitizeExpiresAt(raw.expires_at),
    closedAt: sanitizeVagaDate(raw.closed_at),

    // SEO (onda 19: meta_title/meta_description com trim e teto do
    // proprio sistema — 60/160; branco vira ausencia, gigante corta)
    metaTitle: sanitizeVagaOptionalText(raw.meta_title, VAGA_META_TITLE_MAX_LENGTH),
    metaDescription: sanitizeVagaOptionalText(raw.meta_description, VAGA_META_DESCRIPTION_MAX_LENGTH),
    ogImageUrl: sanitizeVagaHttpUrl(raw.og_image_url),

    // Analytics (leitura ja saneia via countOr: negativo/NaN viram 0,
    // fracionario cai pro inteiro; a onda 18 fecha a escrita direta
    // com CHECK >= 0 no banco — as colunas nasceram sem nenhuma)
    viewCount: countOr(raw.view_count, 0),
    applicationCount: countOr(raw.application_count, 0),
    shareCount: countOr(raw.share_count, 0),
  };
}

export function mapRowToCandidatura(row: CandidaturaRowLike): Candidatura {
  const raw = row as Record<string, unknown>;
  return {
    id: String(raw.id ?? ''),
    vagaId: String(raw.vaga_id ?? ''),
    candidatoProfileId: String(raw.candidato_profile_id ?? ''),
    status: candidaturaStatus(raw.status),
    mensagem: sanitizeVagaOptionalText(raw.mensagem, VAGA_MENSAGEM_MAX_LENGTH),
    curriculoUrl: sanitizeVagaHttpUrl(raw.curriculo_url),
    respostaEmpresa: sanitizeVagaOptionalText(raw.resposta_empresa, VAGA_RESPOSTA_MAX_LENGTH),
    respondedAt: sanitizeVagaDate(raw.responded_at),
    createdAt: sanitizeRequiredVagaDate(raw.created_at, raw.updated_at),
    updatedAt: sanitizeRequiredVagaDate(raw.updated_at, raw.created_at),
  };
}
