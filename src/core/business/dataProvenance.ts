/**
 * Proveniência de dado verificado — comércio e cardápio.
 *
 * Regra do Achegue-se: cadastro nasce vazio e só entra dado verificado com
 * fonte. Até aqui o contrato tinha só `is_verified: boolean` (empresa) e
 * nenhum campo de fonte (item de cardápio) — o selo existia sem dizer de
 * onde o dado veio nem quando foi capturado. Este módulo é o contrato puro
 * da proveniência: quem capturou, de qual fonte, quando, e o veredito.
 *
 * Veredito (regra das 2 fontes pra fechar):
 * - `verificado`: confirmação do dono do negócio OU 2+ fontes independentes
 *   (domínios registráveis distintos) recentes.
 * - `fonte-unica`: 1 fonte recente — pode exibir, não fecha como verificado.
 * - `desatualizado`: fonte mais recente passou da janela de frescor.
 * - `sem-fonte`: nenhuma fonte válida — não exibir como dado verificado.
 */

export type ProvenanceMethod =
  | 'dono-confirmou'
  | 'site-oficial'
  | 'instagram-oficial'
  | 'google-maps'
  | 'visita-presencial'
  | 'telefone'
  | 'outro';

// Alias de tipo (nao interface) de proposito: o payload de captura e
// argumento `Json` das RPCs de provenance, e so tipos-objeto literais
// ganham assinatura de indice implicita pra casar com `Json` —
// interface nao ganha (TS2322 nas chamadas de rpc).
export type DataSource = {
  /** URL pública da fonte (https). Visita/telefone usam a página do negócio. */
  url: string;
  method: ProvenanceMethod;
  /** ISO 8601 da captura. */
  captured_at: string;
};

export interface DataProvenance {
  sources: DataSource[];
}

export type ProvenanceVerdict =
  | 'verificado'
  | 'fonte-unica'
  | 'desatualizado'
  | 'sem-fonte';

/** Janela de frescor padrão: cardápio/preço/horário mudam — 180 dias. */
export const PROVENANCE_FRESH_DAYS = 180;

const METHODS: ReadonlySet<string> = new Set([
  'dono-confirmou',
  'site-oficial',
  'instagram-oficial',
  'google-maps',
  'visita-presencial',
  'telefone',
  'outro',
]);

function hostIs(hostname: string, domain: string): boolean {
  return hostname === domain || hostname.endsWith(`.${domain}`);
}

function isGoogleHost(hostname: string): boolean {
  return /(^|\.)google\.[a-z]{2,}(\.[a-z]{2})?$/.test(hostname);
}

function isGoogleMapsUrl(parsed: URL, hostname: string): boolean {
  if (hostIs(hostname, 'maps.app.goo.gl') || hostIs(hostname, 'goo.gl') || hostIs(hostname, 'g.page')) {
    return true;
  }
  return (
    isGoogleHost(hostname) &&
    (hostname.startsWith('maps.') || parsed.pathname.startsWith('/maps'))
  );
}

/** Plataforma de terceiro: presença oficial lá não é "site oficial". */
const PLATFORM_DOMAINS: readonly string[] = [
  'instagram.com', 'facebook.com', 'fb.com', 'whatsapp.com', 'wa.me',
  'tiktok.com', 'youtube.com', 'youtu.be', 'twitter.com', 'x.com',
  'linkedin.com', 'linktr.ee', 'ifood.com.br', 'tripadvisor.com',
  'tripadvisor.com.br', 'goo.gl', 'g.page',
];

/**
 * Coerência método × host: o rótulo precisa ser verdade. Instagram
 * declarado `site-oficial`, site próprio declarado `instagram-oficial`
 * ou qualquer URL declarada `google-maps` inflava a confiança da fonte
 * sem mudar a evidência. Na dúvida, recusa (fail-closed) — quem capturou
 * redeclara com o método certo. `dono-confirmou`, visita, telefone e
 * `outro` aceitam qualquer host: a página do negócio pode ser qualquer uma.
 */
function methodHostCoherent(method: string, parsed: URL): boolean {
  const hostname = parsed.hostname.toLowerCase().replace(/\.$/, '');
  switch (method) {
    case 'instagram-oficial':
      return hostIs(hostname, 'instagram.com');
    case 'google-maps':
      return isGoogleMapsUrl(parsed, hostname);
    case 'site-oficial':
      return (
        !isGoogleHost(hostname) &&
        !PLATFORM_DOMAINS.some((domain) => hostIs(hostname, domain))
      );
    default:
      return true;
  }
}

/**
 * Fonte precisa ser página pública de verdade: host local/privado não
 * prova nada sobre o negócio. Loopback, localhost, IP de LAN, nome sem
 * domínio (intranet, nas), sufixo `.local` e IP literal (mesmo público:
 * sem domínio registrável não há página identificável do negócio nem
 * independência contável) não viram fonte — dois hosts locais
 * "diferentes" fechavam `verificado` sem nenhuma evidência pública.
 * Espelhado no servidor por `private.provenance_source_host_is_public`
 * (migration 20261212180000).
 */
function isPublicSourceHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, '');
  if (!host) return false;
  if (host === 'localhost' || host.endsWith('.localhost')) return false;
  if (host.endsWith('.local')) return false;
  if (!host.includes('.')) return false;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) return false;
  if (host.includes(':') || host.startsWith('[')) return false;
  return true;
}

/**
 * Identidade da fonte é a PÁGINA, não a string digitada: fragmento
 * (`#precos`, `#contato`) nunca sai do navegador — é posição dentro da
 * mesma página — e porta padrão explícita (`:443`) é a mesma origem
 * sem porta. Sem a forma canônica, variantes da mesma página viravam
 * fontes distintas no armazenamento (dedupe é por URL crua): ocupavam
 * o teto de 10 e podiam expulsar fonte distinta de verdade. Query
 * fica: vai ao servidor e pode mudar a página. Porta não padrão fica:
 * a página pública naquele host segue identificável, no mesmo domínio
 * registrável — porta alta não fabrica independência nem tira a
 * página do ar. Ponto final do host (`loja.com.`) é o mesmo host
 * sem ponto e também unifica (onda 16). Espelhado no servidor por
 * `private.provenance_canonical_source_url` (migrations
 * 20261212190000 e 20261212200000).
 */
function canonicalSourceUrl(parsed: URL): string {
  parsed.hash = '';
  // Ponto final do host e a raiz do DNS (`loja.com.` = `loja.com`):
  // sem tirar, a mesma pagina tinha duas identidades no dedupe.
  if (parsed.hostname.endsWith('.')) {
    parsed.hostname = parsed.hostname.slice(0, -1);
  }
  return parsed.href;
}

/**
 * Forma que o servidor exige da URL gravada (regex das RPCs de
 * captura, migrations da lane). O parser do navegador e mais
 * permissivo que esse contrato — aceita hostname com underscore,
 * que a forma canonica preserva e o servidor recusa: a tela
 * aprovava a fonte, o payload montava e a RPC derrubava a captura
 * inteira com erro cru. Julgar a forma canonica pelo mesmo
 * contrato aqui fecha a divergencia na origem, num ponto so.
 * A faixa da porta (0-65535) o parser ja impoe; no servidor ela
 * vive em `private.provenance_source_port_is_valid` (onda 16).
 */
const SERVER_SOURCE_FORM = /^https:\/\/[A-Za-z0-9.-]+(:[0-9]+)?(\/\S*)?$/;

function validSource(raw: unknown, now: number): DataSource | null {
  if (!raw || typeof raw !== 'object') return null;
  const s = raw as Record<string, unknown>;
  if (typeof s.url !== 'string' || typeof s.captured_at !== 'string') return null;
  if (typeof s.method !== 'string' || !METHODS.has(s.method)) return null;
  let parsed: URL;
  try {
    parsed = new URL(s.url);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password) return null;
  if (!isPublicSourceHost(parsed.hostname)) return null;
  if (!methodHostCoherent(s.method, parsed)) return null;
  const captured = Date.parse(s.captured_at);
  if (!Number.isFinite(captured) || captured > now) return null;
  const url = canonicalSourceUrl(parsed);
  if (!SERVER_SOURCE_FORM.test(url)) return null;
  return { url, method: s.method as ProvenanceMethod, captured_at: s.captured_at };
}

/** Lê proveniência de um Json solto (metadata do item, payload de captura). */
export function parseProvenance(raw: unknown, now: Date = new Date()): DataProvenance {
  const list =
    raw && typeof raw === 'object' && Array.isArray((raw as { sources?: unknown }).sources)
      ? ((raw as { sources: unknown[] }).sources)
      : [];
  const sources = list
    .map((entry) => validSource(entry, now.getTime()))
    .filter((entry): entry is DataSource => entry !== null);
  return { sources };
}

/**
 * Sufixos de segundo nível comuns (domínio registrável tem 3 rótulos):
 * sem isto `loja.com.br` e `outra.com.br` cairiam no mesmo `com.br`.
 */
const SECOND_LEVEL_SUFFIXES: ReadonlySet<string> = new Set([
  'com.br', 'net.br', 'org.br', 'gov.br', 'edu.br', 'art.br', 'eco.br',
  'co.uk', 'org.uk', 'ac.uk', 'gov.uk',
  'com.au', 'net.au', 'org.au', 'co.nz', 'org.nz',
  'com.ar', 'com.mx', 'com.co', 'com.pe', 'com.ve', 'co.jp', 'co.kr',
]);

/**
 * Chave de independência da fonte: domínio registrável, não hostname cru.
 * `www.loja.com.br` + `loja.com.br`, `maps.google.com` + `www.google.com`
 * e `blog.loja.com` + `cardapio.loja.com` são a MESMA fonte com roupa
 * diferente — contar hostname fechava "verificado" com 1 fonte só.
 * Plataforma compartilhada (ex.: subdomínios de um mesmo domínio) cai na
 * mesma chave de propósito: na dúvida, não verifica (fail-closed).
 */
function sourceIndependenceKey(url: string): string {
  const hostname = new URL(url).hostname.toLowerCase().replace(/\.$/, '');
  const labels = hostname.split('.').filter(Boolean);
  if (labels.length <= 2) return hostname;
  const lastTwo = labels.slice(-2).join('.');
  return SECOND_LEVEL_SUFFIXES.has(lastTwo)
    ? labels.slice(-3).join('.')
    : lastTwo;
}

export function provenanceVerdict(
  provenance: DataProvenance,
  now: Date = new Date(),
  freshDays: number = PROVENANCE_FRESH_DAYS,
): ProvenanceVerdict {
  if (provenance.sources.length === 0) return 'sem-fonte';
  const freshMs = freshDays * 24 * 60 * 60 * 1000;
  const recent = provenance.sources.filter(
    (s) => now.getTime() - Date.parse(s.captured_at) <= freshMs,
  );
  if (recent.length === 0) return 'desatualizado';
  if (recent.some((s) => s.method === 'dono-confirmou')) return 'verificado';
  const hosts = new Set(recent.map((s) => sourceIndependenceKey(s.url)));
  return hosts.size >= 2 ? 'verificado' : 'fonte-unica';
}

/** Só `verificado` pode sustentar selo/cardápio como dado confirmado. */
export function isVerifiedProvenance(
  provenance: DataProvenance,
  now: Date = new Date(),
): boolean {
  return provenanceVerdict(provenance, now) === 'verificado';
}

/** Lê `metadata.provenance` de um registro (empresa ou item de cardápio). */
export function provenanceFromMetadata(
  metadata: unknown,
  now: Date = new Date(),
): DataProvenance {
  if (!metadata || typeof metadata !== 'object') return { sources: [] };
  return parseProvenance((metadata as { provenance?: unknown }).provenance, now);
}

export interface VerifiedSeal {
  /** Selo pode ser exibido. */
  showSeal: boolean;
  verdict: ProvenanceVerdict;
  /**
   * `is_verified` antigo sem proveniência registrada: selo mantido na
   * transição, mas o dado precisa de recaptura com fonte pra fechar.
   */
  legacy: boolean;
}

/**
 * Liga a proveniência ao selo da empresa.
 *
 * - Proveniência registrada governa: fonte única, desatualizada ou inválida
 *   derruba o selo mesmo com `is_verified` ligado — selo sem fonte que
 *   sustente é exatamente o defeito que a proveniência corrige.
 * - Sem proveniência registrada, vale o `is_verified` legado (transição):
 *   não apaga selo existente da noite pro dia, mas marca `legacy` pra
 *   recaptura. Cadastro novo nasce com proveniência e cai na regra de cima.
 */
/**
 * Houve registro de proveniencia, mesmo que nao sustente nada?
 * Ausencia de registro (`provenance` ausente/null ou `{sources: []}`)
 * e transicao legada; qualquer outro valor e registro que governa —
 * fonte toda invalida (incoerente, futura, http, malformada) nao pode
 * zerar no parse e devolver o selo pro `is_verified` legado.
 */
function hasRegisteredProvenance(metadata: unknown): boolean {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) {
    return false;
  }
  const raw = (metadata as { provenance?: unknown }).provenance;
  if (raw === undefined || raw === null) return false;
  if (
    typeof raw === 'object' &&
    !Array.isArray(raw) &&
    Array.isArray((raw as { sources?: unknown }).sources) &&
    (raw as { sources: unknown[] }).sources.length === 0
  ) {
    return false;
  }
  return true;
}

export function resolveVerifiedSeal(params: {
  isVerified?: boolean | null;
  metadata?: unknown;
  now?: Date;
}): VerifiedSeal {
  const now = params.now ?? new Date();
  const provenance = provenanceFromMetadata(params.metadata, now);
  const verdict = provenanceVerdict(provenance, now);
  if (hasRegisteredProvenance(params.metadata)) {
    return { showSeal: verdict === 'verificado', verdict, legacy: false };
  }
  return { showSeal: params.isVerified === true, verdict, legacy: true };
}

/**
 * Predicado único do selo pra listagens/filtros: mesma decisão de
 * {@link resolveVerifiedSeal} (que governa a landing), sem cada tela
 * reler o flag cru `is_verified`. Proveniência registrada governa —
 * fonte única/expirada com flag ligado não passa; 2 fontes recentes
 * sem flag passam; legado sem proveniência mantém o flag (transição).
 * Recebe a forma da empresa (`is_verified` + `metadata`) pra filtro e
 * badge consumirem a mesma chamada.
 */
export function hasProvenVerifiedSeal(
  business: { is_verified?: boolean | null; metadata?: unknown },
  now: Date = new Date(),
): boolean {
  return resolveVerifiedSeal({
    isVerified: business?.is_verified,
    metadata: business?.metadata,
    now,
  }).showSeal;
}

/**
 * Veredito do item de cardápio a partir de `metadata.provenance`.
 * Item não tem `is_verified`: preço só é "confirmado" com veredito
 * `verificado` (dono confirmou ou 2 fontes independentes recentes).
 */
export function menuItemProvenanceVerdict(
  metadata: unknown,
  now: Date = new Date(),
): ProvenanceVerdict {
  return provenanceVerdict(provenanceFromMetadata(metadata, now), now);
}

/** Teto de fontes guardadas por registro — as mais recentes vencem. */
export const PROVENANCE_MAX_SOURCES = 10;

function dedupeSources(sources: DataSource[]): DataSource[] {
  const byKey = new Map<string, DataSource>();
  for (const source of sources) {
    const key = `${source.method}\n${source.url}`;
    const existing = byKey.get(key);
    if (!existing || Date.parse(source.captured_at) > Date.parse(existing.captured_at)) {
      byKey.set(key, source);
    }
  }
  return [...byKey.values()]
    .sort((a, b) => Date.parse(b.captured_at) - Date.parse(a.captured_at))
    .slice(0, PROVENANCE_MAX_SOURCES);
}

/**
 * Grava proveniência na captação: funde fontes novas às já registradas no
 * `metadata`, preservando as outras chaves. Fonte inválida é recusada
 * (nunca gravada), duplicata mesma URL+método fica só a captura mais
 * recente, e o histórico é limitado às {@link PROVENANCE_MAX_SOURCES}
 * fontes mais novas. Retorna metadata novo; não muta o original.
 */
export function recordProvenanceSources(
  metadata: unknown,
  incoming: unknown,
  now: Date = new Date(),
): Record<string, unknown> {
  const base =
    metadata && typeof metadata === 'object' && !Array.isArray(metadata)
      ? { ...(metadata as Record<string, unknown>) }
      : {};
  const current = provenanceFromMetadata(base, now).sources;
  const added = parseProvenance(
    Array.isArray(incoming) ? { sources: incoming } : incoming,
    now,
  ).sources;
  const sources = dedupeSources([...current, ...added]);
  if (sources.length > 0) {
    base.provenance = { sources };
  } else {
    delete base.provenance;
  }
  return base;
}

export interface RecaptureCandidate {
  id: string;
  name?: string | null;
  isVerified?: boolean | null;
  metadata?: unknown;
  updatedAt?: string | null;
}

export interface RecaptureQueueEntry {
  id: string;
  name: string | null;
  verdict: ProvenanceVerdict;
  /** Legado: selo antigo sem proveniência registrada. */
  legacy: boolean;
  /** 0 = mais urgente. */
  priority: number;
  reason: string;
  /** Dias desde a fonte mais recente; null sem fonte. */
  sourceAgeDays: number | null;
}

const RECAPTURE_REASONS: Record<string, string> = {
  legado: 'Selo antigo sem fonte registrada — recapturar com proveniência.',
  desatualizado: 'Fonte passou da janela de frescor — recapturar.',
  'fonte-unica': 'Só uma fonte — falta a segunda independente ou o dono.',
  'sem-fonte': 'Sem fonte registrada — captar com proveniência.',
};

/**
 * Fila de recaptura dos legados: tudo que não está `verificado` entra,
 * ordenado por urgência — primeiro o selo antigo sem fonte (risco de
 * exibir dado sem sustentação), depois desatualizado, fonte única e
 * sem fonte sem selo. Dentro da mesma prioridade, fonte/registro mais
 * antigo primeiro. Registro verificado não entra na fila.
 */
export function buildRecaptureQueue(
  records: readonly RecaptureCandidate[],
  now: Date = new Date(),
  freshDays: number = PROVENANCE_FRESH_DAYS,
): RecaptureQueueEntry[] {
  const entries: (RecaptureQueueEntry & { sortStamp: number })[] = [];
  for (const record of records) {
    if (!record || typeof record.id !== 'string' || !record.id) continue;
    const seal = resolveVerifiedSeal({
      isVerified: record.isVerified,
      metadata: record.metadata,
      now,
    });
    const verdict = provenanceVerdict(
      provenanceFromMetadata(record.metadata, now),
      now,
      freshDays,
    );
    if (verdict === 'verificado') continue;
    const legacy = seal.legacy && seal.showSeal;
    const priority = legacy
      ? 0
      : verdict === 'desatualizado'
        ? 1
        : verdict === 'fonte-unica'
          ? 2
          : 3;
    const sources = provenanceFromMetadata(record.metadata, now).sources;
    const newest = sources.reduce(
      (max, s) => Math.max(max, Date.parse(s.captured_at)),
      Number.NEGATIVE_INFINITY,
    );
    const updated = record.updatedAt ? Date.parse(record.updatedAt) : NaN;
    const sortStamp = Number.isFinite(newest)
      ? newest
      : Number.isFinite(updated)
        ? updated
        : Number.POSITIVE_INFINITY;
    entries.push({
      id: record.id,
      name: typeof record.name === 'string' && record.name.trim() ? record.name : null,
      verdict,
      legacy,
      priority,
      reason: RECAPTURE_REASONS[legacy ? 'legado' : verdict],
      sourceAgeDays: Number.isFinite(newest)
        ? Math.floor((now.getTime() - newest) / 86_400_000)
        : null,
      sortStamp,
    });
  }
  return entries
    .sort(
      (a, b) =>
        a.priority - b.priority ||
        a.sortStamp - b.sortStamp ||
        a.id.localeCompare(b.id),
    )
    .map(({ sortStamp: _sortStamp, ...entry }) => entry);
}

/** Linha da proveniência canônica por campo (`business_profile_fact_provenance`). */
export interface FactProvenanceRow {
  field_code?: unknown;
  source_kind?: unknown;
  source_url?: unknown;
  observed_at?: unknown;
  verification_state?: unknown;
}

const FACT_SOURCE_METHODS: Record<string, ProvenanceMethod> = {
  // Instituição declarou o próprio dado = confirmação do dono do perfil.
  institution_declared: 'dono-confirmou',
  official_publication: 'site-oficial',
  third_party_directory: 'outro',
  community_correction: 'outro',
  admin_review: 'outro',
  platform_import: 'outro',
};

/**
 * Converte a proveniência canônica por campo (tabela
 * `business_profile_fact_provenance`, lida via RPC) no mesmo contrato do
 * selo/fila. Sem isto a evidência gravada no banco nunca chegava à tela:
 * empresa com fato verificado caía como legado sem fonte. Linha disputada
 * ou substituída não sustenta selo; sem URL https válida também não
 * (mesma barreira de `parseProvenance`).
 */
export function provenanceFromFactRows(
  rows: unknown,
  now: Date = new Date(),
): DataProvenance {
  if (!Array.isArray(rows)) return { sources: [] };
  const sources = rows.flatMap((row) => {
    if (!row || typeof row !== 'object') return [];
    const fact = row as FactProvenanceRow;
    // Sem estado explícito não sustenta selo: se a RPC omitir o campo
    // numa linha disputada/substituída, aceitar sustentaria o selo com
    // evidência que o banco já derrubou (fail-closed).
    if (
      fact.verification_state !== 'observed' &&
      fact.verification_state !== 'verified'
    ) {
      return [];
    }
    let method =
      typeof fact.source_kind === 'string'
        ? FACT_SOURCE_METHODS[fact.source_kind]
        : undefined;
    if (!method) return [];
    // `official_publication` não distingue site de Instagram; o host
    // distingue. Sem o re-rótulo, publicação oficial no Instagram
    // cairia na coerência método × host e a evidência sumiria.
    if (method === 'site-oficial' && typeof fact.source_url === 'string') {
      try {
        const hostname = new URL(fact.source_url).hostname.toLowerCase();
        if (hostIs(hostname, 'instagram.com')) method = 'instagram-oficial';
      } catch {
        // URL inválida cai na barreira do parseProvenance abaixo.
      }
    }
    return [
      {
        url: fact.source_url,
        method,
        captured_at: fact.observed_at,
      },
    ];
  });
  return { sources: dedupeSources(parseProvenance({ sources }, now).sources) };
}

/**
 * Funde metadata.provenance com os fatos canônicos num metadata só, pra
 * selo e fila enxergarem as duas evidências com uma regra única.
 */
export function metadataWithFactProvenance(
  metadata: unknown,
  factRows: unknown,
  now: Date = new Date(),
): Record<string, unknown> {
  const facts = provenanceFromFactRows(factRows, now).sources;
  if (facts.length === 0) {
    return metadata && typeof metadata === 'object' && !Array.isArray(metadata)
      ? { ...(metadata as Record<string, unknown>) }
      : {};
  }
  return recordProvenanceSources(metadata, facts, now);
}

/** Método de captação -> `source_kind` canônico da tabela de fatos. */
export const CAPTURE_SOURCE_KINDS: Record<ProvenanceMethod, string> = {
  'dono-confirmou': 'institution_declared',
  'site-oficial': 'official_publication',
  'instagram-oficial': 'official_publication',
  'google-maps': 'third_party_directory',
  'visita-presencial': 'admin_review',
  telefone: 'admin_review',
  outro: 'third_party_directory',
};

export type ProvenanceCapturePayloadSource = DataSource & {
  source_kind: string;
};

/**
 * Payload da gravação de captação (RPC `record_business_provenance_capture`):
 * só fonte válida entra, duplicata mesma URL+método fica a mais recente e o
 * `source_kind` canônico vai junto — a RPC re-deriva do método, não confia
 * no cliente. Lista vazia = nada pra gravar (quem chama recusa).
 */
export function buildProvenanceCapturePayload(
  incoming: unknown,
  now: Date = new Date(),
): ProvenanceCapturePayloadSource[] {
  const parsed = parseProvenance(
    Array.isArray(incoming) ? { sources: incoming } : incoming,
    now,
  ).sources;
  return dedupeSources(parsed).map((source) => ({
    ...source,
    source_kind: CAPTURE_SOURCE_KINDS[source.method],
  }));
}

export interface BusinessBirthLinks {
  website?: string | null;
  instagram?: string | null;
  facebook?: string | null;
}

function httpsUrlOrNull(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'https:' && !parsed.username && !parsed.password
      ? parsed.toString()
      : null;
  } catch {
    return null;
  }
}

function socialUrlOrNull(
  raw: string | null | undefined,
  host: string,
): string | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  const value = raw.trim();
  const asUrl = httpsUrlOrNull(value);
  if (asUrl) {
    const hostname = new URL(asUrl).hostname.toLowerCase();
    return hostname === host || hostname.endsWith(`.${host}`) ? asUrl : null;
  }
  const handle = value.replace(/^@/, '').replace(/\/+$/, '');
  if (!/^[A-Za-z0-9._-]{1,64}$/.test(handle)) return null;
  return `https://www.${host}/${handle}/`;
}

/**
 * Website de nascimento precisa ser site do próprio negócio: URL de
 * plataforma de terceiro (Instagram, Facebook, WhatsApp, Google, Linktree
 * etc.) colada no campo website virava `dono-confirmou` e fechava selo
 * verificado sem passar pela validação do canal. Canal de terceiro só
 * entra pelo campo dedicado (instagram/facebook, host/handle validados);
 * no campo website vale a mesma coerência de `site-oficial`.
 */
function birthWebsiteUrlOrNull(raw: string | null | undefined): string | null {
  const url = httpsUrlOrNull(raw);
  if (!url) return null;
  return methodHostCoherent('site-oficial', new URL(url)) ? url : null;
}

/**
 * Fonte de nascimento do cadastro: quem cria a empresa autenticado declara
 * os links oficiais no próprio cadastro — isso é confirmação do dono sobre
 * aqueles canais, não dado inventado. Sem link válido, nasce sem fonte e
 * cai na fila de recaptura (nunca selo fingido). Link http, credencial na
 * URL, handle inválido ou plataforma no campo website não vira fonte.
 */
export function birthProvenanceSources(
  links: BusinessBirthLinks,
  now: Date = new Date(),
): DataSource[] {
  const captured_at = now.toISOString();
  const candidates: (string | null)[] = [
    birthWebsiteUrlOrNull(links.website),
    socialUrlOrNull(links.instagram, 'instagram.com'),
    socialUrlOrNull(links.facebook, 'facebook.com'),
  ];
  const sources = candidates
    .filter((url): url is string => url !== null)
    .map((url) => ({ url, method: 'dono-confirmou' as const, captured_at }));
  return dedupeSources(parseProvenance({ sources }, now).sources);
}

export interface MenuReadinessItem {
  id?: string | null;
  name?: string | null;
  is_available?: boolean | null;
  metadata?: unknown;
  provenance?: DataProvenance | null;
}

/** Item disponivel ainda nao confirmado: alvo da acao de registrar fonte. */
export interface MenuReadinessCandidateItem {
  id: string;
  name: string | null;
  verdict: Exclude<ProvenanceVerdict, 'verificado'>;
  sourceCount: number;
}

export interface FirstRealMenuReadiness {
  /** Cardápio real publicável: item disponível com preço confirmado. */
  ready: boolean;
  availableItems: number;
  verifiedItems: number;
  /** Bloqueios em PT; vazio quando pronto. */
  blockers: string[];
}

/**
 * Gate do primeiro cardápio real: demo e item sem fonte não contam.
 * Pronto só com pelo menos 1 item disponível cujo preço tem veredito
 * `verificado` (dono confirmou ou 2 fontes independentes recentes).
 * Item indisponível verificado não publica cardápio sozinho.
 */
export function firstRealMenuReadiness(
  items: readonly MenuReadinessItem[],
  now: Date = new Date(),
): FirstRealMenuReadiness {
  const available = (items ?? []).filter(
    (item) => item && item.is_available !== false,
  );
  const verifiedItems = available.filter((item) => {
    const provenance =
      item.provenance ?? provenanceFromMetadata(item.metadata, now);
    return provenanceVerdict(provenance, now) === 'verificado';
  }).length;
  const blockers: string[] = [];
  if (available.length === 0) {
    blockers.push('Nenhum item disponível — cadastrar o primeiro item real.');
  } else if (verifiedItems === 0) {
    blockers.push(
      'Nenhum item com preço confirmado — falta fonte do dono ou 2 fontes independentes recentes.',
    );
  }
  return {
    ready: verifiedItems > 0,
    availableItems: available.length,
    verifiedItems,
    blockers,
  };
}

export interface ExplicitCaptureSourceInput {
  url?: string | null;
  method?: string | null;
}

export interface ExplicitCaptureSourceResult {
  source: DataSource | null;
  /** Erro em PT pra tela; null quando vazio (opcional) ou válido. */
  error: string | null;
}

/**
 * Fonte explícita digitada na tela de cadastro (quando não há link
 * oficial): campo vazio é opcional e não é erro; preenchido precisa ser
 * https sem credencial e método da whitelist — mesma barreira do resto
 * do contrato, com mensagem PT pra tela recusar antes de publicar em vez
 * de a mutation recusar depois. `dono-confirmou` digitado aqui não vale:
 * confirmação do dono nasce dos links oficiais que ele declara, não de
 * um método escolhido num select.
 */
export function explicitCaptureSource(
  input: ExplicitCaptureSourceInput,
  now: Date = new Date(),
): ExplicitCaptureSourceResult {
  const url = typeof input?.url === 'string' ? input.url.trim() : '';
  if (!url) return { source: null, error: null };
  const method = typeof input?.method === 'string' ? input.method : '';
  if (!METHODS.has(method) || method === 'dono-confirmou') {
    return {
      source: null,
      error: 'Escolha como a fonte foi capturada (site oficial, Instagram, Google Maps, visita ou telefone).',
    };
  }
  const source = validSource(
    { url, method, captured_at: now.toISOString() },
    now.getTime(),
  );
  if (!source) {
    return {
      source: null,
      error: 'Fonte invalida: informe uma URL https publica, sem usuario/senha, coerente com o metodo (Instagram oficial precisa ser instagram.com, Google Maps precisa ser do Google e site oficial nao pode ser rede social).',
    };
  }
  return { source, error: null };
}

export interface MenuReadinessBusinessInput {
  businessId: string;
  businessName?: string | null;
  items: readonly MenuReadinessItem[];
}

export interface MenuReadinessEntry extends FirstRealMenuReadiness {
  businessId: string;
  businessName: string | null;
  /**
   * Itens disponiveis nao confirmados com id, do mais perto de fechar
   * (fonte unica) pro mais longe (sem fonte): a tela do gate registra a
   * fonte direto no item, sem o admin cacar o item em outra tela.
   */
  candidateItems: MenuReadinessCandidateItem[];
}

const CANDIDATE_PRIORITY: Record<MenuReadinessCandidateItem['verdict'], number> = {
  'fonte-unica': 0,
  desatualizado: 1,
  'sem-fonte': 2,
};

function menuCandidateItems(
  items: readonly MenuReadinessItem[],
  now: Date,
): MenuReadinessCandidateItem[] {
  const candidates: MenuReadinessCandidateItem[] = [];
  for (const item of items ?? []) {
    if (!item || item.is_available === false) continue;
    if (typeof item.id !== 'string' || !item.id) continue;
    const provenance =
      item.provenance ?? provenanceFromMetadata(item.metadata, now);
    const verdict = provenanceVerdict(provenance, now);
    if (verdict === 'verificado') continue;
    candidates.push({
      id: item.id,
      name:
        typeof item.name === 'string' && item.name.trim()
          ? item.name.trim()
          : null,
      verdict,
      sourceCount: provenance.sources.length,
    });
  }
  return candidates.sort(
    (a, b) =>
      CANDIDATE_PRIORITY[a.verdict] - CANDIDATE_PRIORITY[b.verdict] ||
      (a.name ?? a.id).localeCompare(b.name ?? b.id),
  );
}

/**
 * Gate do primeiro cardápio real por restaurante, ordenado pra caçar o
 * primeiro: pronto primeiro, depois quem tem mais item confirmado e mais
 * item disponível (mais perto de fechar), nome como desempate. Empresa
 * repetida funde os itens; sem id válido não entra.
 */
export function buildMenuReadinessByBusiness(
  businesses: readonly MenuReadinessBusinessInput[],
  now: Date = new Date(),
): MenuReadinessEntry[] {
  const byId = new Map<string, MenuReadinessBusinessInput & { items: MenuReadinessItem[] }>();
  for (const business of businesses ?? []) {
    if (!business || typeof business.businessId !== 'string' || !business.businessId) continue;
    const existing = byId.get(business.businessId);
    if (existing) {
      existing.items.push(...(business.items ?? []));
      if (!existing.businessName && business.businessName) {
        existing.businessName = business.businessName;
      }
    } else {
      byId.set(business.businessId, {
        businessId: business.businessId,
        businessName:
          typeof business.businessName === 'string' && business.businessName.trim()
            ? business.businessName.trim()
            : null,
        items: [...(business.items ?? [])],
      });
    }
  }
  return [...byId.values()]
    .map((business) => ({
      businessId: business.businessId,
      businessName: business.businessName,
      ...firstRealMenuReadiness(business.items, now),
      candidateItems: menuCandidateItems(business.items, now),
    }))
    .sort(
      (a, b) =>
        Number(b.ready) - Number(a.ready) ||
        b.verifiedItems - a.verifiedItems ||
        b.availableItems - a.availableItems ||
        (a.businessName ?? a.businessId).localeCompare(b.businessName ?? b.businessId),
    );
}
