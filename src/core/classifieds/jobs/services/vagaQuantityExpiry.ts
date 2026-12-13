/**
 * Saneamento de quantidade e expiracao de vaga (onda 10).
 *
 * A leitura e a escrita de vagas confiavam na linha crua do banco tambem
 * nestes dois campos:
 * - vagas_quantidade: a leitura aceitava qualquer number (0, negativo,
 *   fracionario e ate NaN, porque typeof NaN === "number") e exibia
 *   "0 vagas"/"2.5 vagas"; a escrita gravava o valor cru pelo servico.
 * - expires_at: a leitura transformava string invalida em Invalid Date,
 *   que nunca compara como expirado (Invalid Date < now === false) e
 *   quebra a formatacao; a escrita gravava expiracao no passado, e a vaga
 *   nascia invisivel (a leitura publica exige expires_at > now()) sem
 *   nenhum erro pra quem publicou. O banco nao tinha CHECK de expiracao.
 *
 * Contrato (mesmo da lane de classificados, ondas 6-8): na leitura, valor
 * invalido vira o padrao honesto (quantidade 1, o DEFAULT da coluna;
 * expiracao ausente); na escrita, valor presente e invalido e recusado
 * com erro explicito — nunca e inventado, clampado nem gravado sujo.
 */

/** Quantidade de vagas na leitura: so inteiro finito >= 1 e quantidade; resto = 1 (DEFAULT da coluna). */
export function sanitizeVagasQuantidade(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 1;
  if (!Number.isInteger(value) || value < 1) return 1;
  return value;
}

/**
 * Quantidade de vagas na escrita: ausente/null segue valido (o banco
 * aplica o DEFAULT); presente precisa ser inteiro finito >= 1.
 */
export function assertValidVagasQuantidade(value: unknown): void {
  if (value === undefined || value === null) return;
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    !Number.isInteger(value) ||
    value < 1
  ) {
    throw new Error("Quantidade de vagas e invalida.");
  }
}

/**
 * Data opcional na leitura (onda 13): Date valida ou string parseavel
 * viram Date; string invalida, Invalid Date e qualquer outro tipo viram
 * ausencia (undefined). E o contrato unico de TODAS as datas opcionais
 * da vaga/candidatura (expires_at, published_at, closed_at,
 * responded_at) — antes so o expires_at era saneado e as demais viravam
 * Invalid Date, que nunca compara como passado, quebra a formatacao
 * ("Invalid Date" na tela) e envenena ordenacao por getTime() NaN.
 */
export function sanitizeVagaDate(value: unknown): Date | undefined {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? undefined : value;
  }
  if (typeof value === "string" && value.trim().length > 0) {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? undefined : parsed;
  }
  return undefined;
}

/**
 * Expiracao na leitura: Date valida ou string parseavel viram Date;
 * string invalida, Invalid Date e qualquer outro tipo viram ausencia
 * (undefined) — nunca um Invalid Date que finge que a vaga nao expira.
 */
export function sanitizeExpiresAt(value: unknown): Date | undefined {
  return sanitizeVagaDate(value);
}

/**
 * Data obrigatoria na leitura (onda 13, created_at/updated_at): o tipo
 * exige Date, mas a linha suja nao pode virar Invalid Date nem "agora"
 * (agora fingiria vaga recem-criada: selo de "nova" e topo da ordenacao
 * por recencia). Usa a primeira data valida entre os candidatos (a
 * propria, depois as irma da linha); sem nenhuma valida, cai pra epoch
 * 0 — deterministicamente a mais antiga, nunca exibida como nova.
 */
export function sanitizeRequiredVagaDate(...values: unknown[]): Date {
  for (const value of values) {
    const parsed = sanitizeVagaDate(value);
    if (parsed) return parsed;
  }
  return new Date(0);
}

/**
 * Teto de cada item das listas da vaga (onda 30): tags, beneficios,
 * requisitos, diferenciais e responsabilidades nasceram TEXT[] sem
 * CHECK nenhuma (tags/beneficios em 20260416110000; as outras tres
 * em 20260920004231) e nenhum limite de item/contagem
 * existe no formulario nem no banco. O teto por item e o generico
 * dos textos curtos de apoio do modulo (onda 18: 1000, o mesmo
 * MAX_REPORT_DESCRIPTION) — item gigante nao e rotulo nem topico.
 * Contagem nao ganha teto: o sistema nao declara nenhum (o
 * formulario nao limita) e inventar um recusaria vaga legitima.
 */
export const VAGA_LIST_ITEM_MAX_LENGTH = 1000;

/**
 * Lista de textos na leitura (onda 13): tags/beneficios/requisitos e
 * afins passavam com cast cru — numero, objeto ou null dentro do array
 * quebrava a renderizacao e exibia lixo. So strings sobrevivem, com
 * trim, sem vazias e sem duplicadas (ordem preservada). Onda 30: cada
 * item sobrevivente corta no teto VAGA_LIST_ITEM_MAX_LENGTH, como os
 * demais textos do modulo — item gigante persistido nao renderiza
 * inteiro.
 */
export function sanitizeStringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of value) {
    if (typeof item !== "string") continue;
    const trimmed = item.trim().slice(0, VAGA_LIST_ITEM_MAX_LENGTH);
    if (trimmed.length === 0 || seen.has(trimmed)) continue;
    seen.add(trimmed);
    result.push(trimmed);
  }
  return result;
}

/**
 * Lista de textos na escrita (onda 30): ate a onda 29 o portao de
 * escrita (assertValidVagaWrite) nem conhecia os cinco campos e
 * create/update gravavam as listas cruas — nao-array quebrava no
 * tipo da coluna com erro cru, item nao-string/vazio/duplicado e
 * item gigante persistiam, e a leitura (onda 13) descartava parte
 * em silencio, fingindo que o dado gravado era outro. Contrato:
 * undefined segue valido (update parcial nao julga o que nao toca);
 * presente precisa ser array de strings, e item presente acima do
 * teto recusa com erro explicito nomeando o campo — a gravacao usa
 * sanitizeStringList, entao branco e duplicada nunca persistem
 * (mesmo contrato do formulario: trim + sem duplicadas).
 */
export function assertValidVagaStringList(
  value: unknown,
  campo: string,
): void {
  if (value === undefined) return;
  if (!Array.isArray(value)) {
    throw new Error(`A lista de ${campo} da vaga e invalida: informe uma lista de textos.`);
  }
  for (const item of value) {
    if (typeof item !== "string") {
      throw new Error(`A lista de ${campo} da vaga e invalida: cada item precisa ser um texto.`);
    }
    if (item.trim().length > VAGA_LIST_ITEM_MAX_LENGTH) {
      throw new Error(
        `A lista de ${campo} da vaga e invalida: cada item precisa ter no maximo ${VAGA_LIST_ITEM_MAX_LENGTH} caracteres.`,
      );
    }
  }
}

/**
 * Expiracao na escrita: expiracao presente precisa ser estritamente no
 * futuro. No passado (ou igual a agora) a vaga nasceria invisivel na
 * leitura publica — recusa explicita em vez de publicar uma vaga morta.
 * Fechar vaga de proposito e papel do status, nao da expiracao.
 */
export function assertValidExpiresAt(expiresAt: Date | undefined, now: Date): void {
  if (expiresAt === undefined) return;
  if (expiresAt.getTime() <= now.getTime()) {
    throw new Error("Data de expiracao da vaga deve ser no futuro.");
  }
}

/** Teto de URL aceita (mesmo INPUT_VALIDATION.MAX_URL_LENGTH do app). */
const VAGA_URL_MAX_LENGTH = 2048;

/**
 * URL de candidatura/contato na leitura (onda 14): application_url e o
 * contato_url legado passavam crus nos dois mappers — qualquer string
 * valia, inclusive esquema nao-http ("javascript:", "data:"), URL com
 * credencial embutida, texto sem esquema e lixo com espaco/controle.
 * O clique na tela publica ja era protegido (openSafeExternalUrl), mas
 * o dado sujo seguia persistido e exibido como link no admin e em
 * qualquer consumidor futuro do dominio.
 *
 * Contrato (mesma classe do sameAs de empresas, SEO onda 11): so URL
 * absoluta http:// ou https://, sem credencial, sem espaco nem caractere
 * de controle, ate 2048 caracteres, sobrevive — devolvida com trim, sem
 * reescrever o que o dono digitou. Todo o resto vira ausencia: nunca se
 * inventa esquema, nunca se "conserta" a URL.
 */
export function sanitizeVagaHttpUrl(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > VAGA_URL_MAX_LENGTH) return undefined;
  if (/\s/.test(trimmed)) return undefined;
  for (let index = 0; index < trimmed.length; index += 1) {
    const code = trimmed.charCodeAt(index);
    if (code <= 31 || code === 127) return undefined;
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return undefined;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return undefined;
  if (parsed.username || parsed.password) return undefined;
  if (!parsed.hostname) return undefined;
  return trimmed;
}

/**
 * URL de candidatura na escrita (onda 14): ausente/null/vazia segue
 * valido (vaga sem link externo, ou limpar o link no update); presente
 * precisa ser URL http/https completa — esquema nao-http, credencial
 * embutida, texto sem esquema e lixo sao recusados com erro explicito
 * antes de gravar, em vez de persistir dado que a leitura descartaria.
 */
export function assertValidVagaApplicationUrl(value: unknown): void {
  if (value === undefined || value === null) return;
  if (typeof value === "string" && value.trim().length === 0) return;
  if (sanitizeVagaHttpUrl(value) === undefined) {
    throw new Error(
      "Link de candidatura da vaga e invalido: informe uma URL completa com http:// ou https://.",
    );
  }
}

/**
 * URL de imagem na escrita (onda 15): empresa_logo_url e og_image_url
 * sao a mesma classe da onda 14 — copiadas cruas no mapper unico
 * (typeof string bastava) e gravadas cruas no create/update. Diferente
 * do link de candidatura, aqui o dano e renderizacao: a logo vira
 * <img src> no card e no detalhe publico e a og_image_url vira a
 * imagem de compartilhamento da vaga — esquema nao-http ("data:",
 * "javascript:"), credencial embutida, texto sem esquema e lixo com
 * espaco/controle persistiam e eram servidos como imagem.
 *
 * Contrato identico ao da candidatura, reaproveitando o mesmo puro:
 * na leitura, sanitizeVagaHttpUrl (invalida vira ausencia); na escrita,
 * ausente/null/vazia segue valido (vaga sem logo/imagem, ou limpar no
 * update) e presente invalida recusa com erro explicito nomeando o
 * campo, antes de gravar.
 */
export function assertValidVagaImageUrl(
  value: unknown,
  campo: "Logo da empresa" | "Imagem de compartilhamento",
): void {
  if (value === undefined || value === null) return;
  if (typeof value === "string" && value.trim().length === 0) return;
  if (sanitizeVagaHttpUrl(value) === undefined) {
    throw new Error(
      `${campo} da vaga e invalida: informe uma URL completa com http:// ou https://.`,
    );
  }
}

/**
 * URL do curriculo da candidatura na escrita (onda 16): curriculo_url
 * da tabela vaga_applications e a mesma classe das ondas 14/15 —
 * mapRowToCandidatura copiava a string crua (typeof string bastava) e
 * applyToVaga gravava cru (so trim). O link do curriculo e entregue a
 * empresa dona da vaga como link clicavel da candidatura: esquema
 * nao-http ("javascript:", "data:"), credencial embutida, texto sem
 * esquema e lixo com espaco/controle persistiam e eram servidos como
 * link de curriculo.
 *
 * Contrato identico ao das ondas 14/15, reaproveitando o mesmo puro:
 * na leitura, sanitizeVagaHttpUrl (invalida vira ausencia); na escrita,
 * ausente/null/vazia segue valido (candidatura sem link de curriculo)
 * e presente invalida recusa com erro explicito antes de gravar.
 */
export function assertValidVagaCurriculoUrl(value: unknown): void {
  if (value === undefined || value === null) return;
  if (typeof value === "string" && value.trim().length === 0) return;
  if (sanitizeVagaHttpUrl(value) === undefined) {
    throw new Error(
      "Link do curriculo da candidatura e invalido: informe uma URL completa com http:// ou https://.",
    );
  }
}

/**
 * Telefone/WhatsApp de candidatura na leitura (onda 17): os canais de
 * contato da vaga (application_whatsapp/application_phone) passavam
 * crus nos dois mappers — bastava ser string. Texto sem digito nenhum,
 * numero curto demais pra discar, letra misturada e lixo com controle
 * persistiam e eram exibidos como contato da vaga; o clique tinha
 * guarda parcial (so o WhatsApp conferia >= 10 digitos, o telefone
 * abria tel: com qualquer digito), mas o dado sujo seguia no dominio.
 *
 * Contrato: telefone brasileiro de verdade — depois de tirar a
 * formatacao, 10 ou 11 digitos (DDD + numero), ou 12/13 comecando com
 * 55 (DDI). So digitos, espacos e os separadores usuais ( ) - e um +
 * inicial sobrevivem no texto; qualquer outro caractere (letra,
 * controle) invalida. Devolve o texto com trim, sem reescrever a
 * formatacao que o dono digitou; o resto vira ausencia.
 */
export function sanitizeVagaContactPhone(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > 32) return undefined;
  if (!/^\+?[0-9 ()-]+$/.test(trimmed)) return undefined;
  const digits = trimmed.replace(/\D/g, "");
  if (digits.length === 10 || digits.length === 11) return trimmed;
  if ((digits.length === 12 || digits.length === 13) && digits.startsWith("55")) {
    return trimmed;
  }
  return undefined;
}

/**
 * E-mail de candidatura na leitura (onda 17): application_email passava
 * cru nos dois mappers — texto sem @, sem dominio, com espaco/controle
 * e string gigante persistiam como e-mail da vaga; buildMailtoUrl ja
 * recusava na hora do clique, mas o endereco sujo seguia exibido e
 * persistido. Contrato: mesmo formato do buildMailtoUrl (um @, dominio
 * com ponto), trim, ate 254 caracteres, sem espaco nem controle.
 */
export function sanitizeVagaContactEmail(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > 254) return undefined;
  if (/[\s]/.test(trimmed)) return undefined;
  for (let index = 0; index < trimmed.length; index += 1) {
    const code = trimmed.charCodeAt(index);
    if (code <= 31 || code === 127) return undefined;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) return undefined;
  return trimmed;
}

/**
 * Telefone/WhatsApp de candidatura na escrita (onda 17): ausente/null/
 * vazio segue valido (vaga sem aquele canal, ou limpar no update);
 * presente precisa ser telefone brasileiro valido pelo contrato da
 * leitura — texto sem digito, numero curto e letra misturada sao
 * recusados com erro explicito nomeando o campo, antes de gravar.
 */
export function assertValidVagaContactPhone(
  value: unknown,
  campo: "WhatsApp de candidatura" | "Telefone de candidatura",
): void {
  if (value === undefined || value === null) return;
  if (typeof value === "string" && value.trim().length === 0) return;
  if (sanitizeVagaContactPhone(value) === undefined) {
    throw new Error(
      `${campo} da vaga e invalido: informe DDD + numero (com ou sem o 55 do Brasil).`,
    );
  }
}

/**
 * E-mail de candidatura na escrita (onda 17): mesmo contrato da
 * leitura — ausente/null/vazio segue valido; presente precisa ter
 * formato de e-mail, senao recusa com erro explicito antes de gravar.
 */
export function assertValidVagaContactEmail(value: unknown): void {
  if (value === undefined || value === null) return;
  if (typeof value === "string" && value.trim().length === 0) return;
  if (sanitizeVagaContactEmail(value) === undefined) {
    throw new Error(
      "E-mail de candidatura da vaga e invalido: informe um endereco de e-mail completo.",
    );
  }
}

/**
 * Tetos dos textos livres da vaga/candidatura (onda 18). As colunas
 * nasceram TEXT sem limite nenhum e os mappers copiavam com String(...)
 * ou cast — sem trim e sem teto: string gigante persistia por escrita
 * direta e renderizava inteira no card, no detalhe e no admin.
 * Os tetos sao os do proprio sistema, nao numeros novos:
 * - titulo/descricao: JOB_FORM_LIMITS do formulario de publicacao
 *   (MAX_TITLE 120, MAX_DESCRIPTION 3000);
 * - resumo: o tipo documenta "Resumo para cards (150-200 chars)" e o
 *   workflow de publicacao gera com slice(0, 180) — teto 200;
 * - jornada/instrucoes/mensagem/resposta: textos curtos de apoio, sem
 *   limite proprio no formulario — teto de 1000, o mesmo do outro
 *   texto livre do modulo (MAX_REPORT_DESCRIPTION).
 */
export const VAGA_TITULO_MAX_LENGTH = 120;
export const VAGA_DESCRICAO_MAX_LENGTH = 3000;
export const VAGA_RESUMO_MAX_LENGTH = 200;
export const VAGA_JORNADA_MAX_LENGTH = 1000;
export const VAGA_INSTRUCOES_MAX_LENGTH = 1000;
export const VAGA_MENSAGEM_MAX_LENGTH = 1000;
export const VAGA_RESPOSTA_MAX_LENGTH = 1000;

/**
 * Tetos dos textos de SEO da vaga (onda 19): meta_title e
 * meta_description nasceram TEXT sem limite (meta_title em
 * 20260920004231) e o mapper unico copiava a string crua — sem trim
 * (branco virava titulo de compartilhamento) e sem teto (string
 * gigante persistia por escrita direta e era servida como
 * titulo/descricao de compartilhamento da vaga). Os tetos sao os do
 * proprio sistema, nao numeros novos: a tela de SEO do app exibe
 * "60 caracteres" pro meta titulo e "160 caracteres" pra meta
 * descricao (EventsOrganizerStepSeoExtras) e o workflow de
 * publicacao da vaga gera a meta_description com slice(0, 160)
 * (VagasPublishWorkflowService). Leitura/escrita reusam
 * sanitizeVagaOptionalText/assertValidVagaOptionalText da onda 18 —
 * nenhuma regra duplicada.
 */
export const VAGA_META_TITLE_MAX_LENGTH = 60;
export const VAGA_META_DESCRIPTION_MAX_LENGTH = 160;

/**
 * Tetos dos textos de identidade/classificacao da vaga (onda 20):
 * empresa_nome, categoria, subcategoria e bairro_nome nasceram TEXT
 * sem limite e o mapper unico ainda os copiava crus — empresa_nome e
 * categoria com String(...) (numero virava "123", objeto virava
 * "[object Object]"), subcategoria/bairro_nome com typeof string e
 * nada mais (sem trim, sem teto). Create/update gravavam os tres
 * primeiros crus e o banco nao tinha CHECK nenhuma. O teto e o do
 * proprio sistema: o formulario de publicacao limita o nome da
 * empresa a 100 caracteres (InfoStep, maxLength={100}) — rotulos
 * curtos da mesma classe (categoria, subcategoria e nome do bairro
 * sao exibidos truncados nos cards) usam o mesmo teto. Leitura e
 * escrita reusam sanitize/assert da onda 18 — nenhuma regra
 * duplicada. bairro_nome nao tem escritor no servico (campo
 * desnormalizado): so leitura e banco.
 */
export const VAGA_EMPRESA_NOME_MAX_LENGTH = 100;
export const VAGA_CATEGORIA_MAX_LENGTH = 100;
export const VAGA_SUBCATEGORIA_MAX_LENGTH = 100;
export const VAGA_BAIRRO_NOME_MAX_LENGTH = 100;

/**
 * Texto obrigatorio na leitura (onda 18): titulo/descricao sao
 * NOT NULL no banco e string no tipo, mas a linha suja (numero,
 * objeto, null) virava "123"/"[object Object]" pelo String(...) cru.
 * Contrato: so string sobrevive, com trim e teto (slice, mesmo
 * desenho do sanitizeSalarioTexto); o resto vira "" — nunca texto
 * inventado a partir de outro tipo.
 */
export function sanitizeVagaRequiredText(value: unknown, maxLength: number): string {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, maxLength);
}

/**
 * Texto opcional na leitura (onda 18): resumo, jornada, instrucoes,
 * mensagem e resposta passavam com typeof string e nada mais — sem
 * trim (espaco puro virava texto) e sem teto. Contrato: so string
 * sobrevive, com trim; vazia depois do trim vira ausencia; acima do
 * teto corta no teto (slice), como o salarioTexto.
 */
export function sanitizeVagaOptionalText(
  value: unknown,
  maxLength: number,
): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (trimmed.length === 0) return undefined;
  return trimmed.slice(0, maxLength);
}

/**
 * Texto obrigatorio na escrita (onda 18): undefined segue valido
 * (update parcial nao julga o que nao toca); presente precisa ser
 * string nao-vazia depois do trim e dentro do teto — null, outro
 * tipo, branco e gigante sao recusados com erro explicito nomeando o
 * campo, antes de gravar (o formulario ja limita, quem chama o
 * servico direto recebe o mesmo contrato).
 */
export function assertValidVagaRequiredText(
  value: unknown,
  campo: string,
  maxLength: number,
): void {
  if (value === undefined) return;
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`${campo} nao pode ficar em branco.`);
  }
  if (value.trim().length > maxLength) {
    throw new Error(`${campo} excede o limite de ${maxLength} caracteres.`);
  }
}

/**
 * Texto opcional na escrita (onda 18): ausente/null/vazio segue
 * valido (campo sem texto, ou limpar no update); presente precisa ser
 * string dentro do teto — outro tipo e gigante recusam com erro
 * explicito nomeando o campo, antes de gravar.
 */
export function assertValidVagaOptionalText(
  value: unknown,
  campo: string,
  maxLength: number,
): void {
  if (value === undefined || value === null) return;
  if (typeof value !== "string") {
    throw new Error(`${campo} tem formato invalido.`);
  }
  if (value.trim().length > maxLength) {
    throw new Error(`${campo} excede o limite de ${maxLength} caracteres.`);
  }
}

/**
 * Slug da vaga (onda 21): a coluna nasceu TEXT UNIQUE NOT NULL em
 * 20260416180000 (legado preenchido com gen_random_uuid()::text) e o
 * mapper unico era o ultimo campo copiado com String(...) cru —
 * numero virava "123", objeto "[object Object]", e maiuscula, espaco,
 * acento e string gigante viravam a URL canonica da vaga
 * (/vagas/:uf/:cidade/:slug, consumida pelo detalhe e pelo SEO).
 * Create gravava o slug cru (assertValidVagaWrite nem conhecia o
 * campo) e o banco nao tinha CHECK nenhuma de formato.
 *
 * Contrato — o do proprio sistema, nenhum numero novo:
 * - formato: o que o gerador da vaga produz (generateSlug:
 *   [a-z0-9] minusculo separado por hifens simples, sem hifen nas
 *   pontas) — o mesmo alfabeto do slug de profissional
 *   (professionalSchemas) e dos slugs legados UUID/mock-feed;
 * - teto: a maior saida legitima do gerador = titulo no teto do
 *   formulario (VAGA_TITULO_MAX_LENGTH, 120) + "-" + empresa no teto
 *   do formulario (VAGA_EMPRESA_NOME_MAX_LENGTH, 100) + "-" +
 *   timestamp base36 do Date.now() (8 caracteres).
 */
export const VAGA_SLUG_MAX_LENGTH =
  VAGA_TITULO_MAX_LENGTH + 1 + VAGA_EMPRESA_NOME_MAX_LENGTH + 1 + 8;

export const VAGA_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * Slug na leitura (onda 21): so string dentro do formato e do teto
 * sobrevive, devolvida como esta (slug nao tem trim — espaco ja e
 * formato invalido); tipo errado, maiuscula, acento, hifen na ponta
 * ou duplicado, branco e gigante viram ausencia — nunca um
 * String(...) inventado a partir de outro tipo nem lixo servido
 * como URL canonica.
 */
export function sanitizeVagaSlug(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  if (value.length === 0 || value.length > VAGA_SLUG_MAX_LENGTH) return undefined;
  if (!VAGA_SLUG_PATTERN.test(value)) return undefined;
  return value;
}

/**
 * Slug na escrita (onda 21): undefined segue valido (update parcial
 * nao julga o que nao toca — e o updateVaga nem mapeia slug: slug e
 * imutavel pelo servico); presente precisa satisfazer o contrato da
 * leitura — null, branco, outro tipo, formato fora do alfabeto e
 * gigante sao recusados com erro explicito antes de gravar, em vez
 * de persistir um slug que a leitura descartaria e o detalhe nao
 * acharia.
 */
export function assertValidVagaSlug(value: unknown): void {
  if (value === undefined) return;
  if (sanitizeVagaSlug(value) === undefined) {
    throw new Error(
      "Slug da vaga e invalido: use apenas letras minusculas, numeros e hifens, sem hifen nas pontas.",
    );
  }
}
