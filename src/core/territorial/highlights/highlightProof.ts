/**
 * Prova única dos destaques territoriais (fail-closed).
 * Território, linha ou escrita sem prova nunca viram destaque afirmado,
 * e erro de leitura nunca vira lista vazia.
 */
import type {
  HighlightQuery,
  HighlightStatus,
  HighlightTerritoryType,
  HighlightType,
  TerritorialHighlight,
} from './types';

const TERRITORY_TYPES: ReadonlySet<string> = new Set(['location', 'group']);
const HIGHLIGHT_TYPES: ReadonlySet<string> = new Set([
  'business',
  'service',
  'classified',
  'event',
  'creator',
  'notice',
]);
const STATUSES: ReadonlySet<string> = new Set(['active', 'inactive']);

export function isProvenId(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.trim() === value &&
    value.length > 0 &&
    value !== 'undefined' &&
    value !== 'null'
  );
}

export function proveHighlightQuery(query: HighlightQuery): HighlightQuery {
  if (
    !query ||
    typeof query !== 'object' ||
    !TERRITORY_TYPES.has(query.territory_type) ||
    !isProvenId(query.territory_ref_id) ||
    (query.only_valid !== undefined && typeof query.only_valid !== 'boolean')
  ) {
    throw new Error('Território do destaque não provado');
  }
  return query;
}

export function isProvenHighlightQuery(query: HighlightQuery): boolean {
  try {
    proveHighlightQuery(query);
    return true;
  } catch {
    return false;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function optionalText(value: unknown): boolean {
  return value === null || value === undefined ||
    (typeof value === 'string' && value.trim().length > 0);
}

function validDateOrNull(value: unknown): value is string | null | undefined {
  return (
    value === null ||
    value === undefined ||
    (typeof value === 'string' && Number.isFinite(Date.parse(value)))
  );
}

export function proveHighlight(
  value: unknown,
  expected?: { territory_type: HighlightTerritoryType; territory_ref_id: string },
  onlyValid = false,
  now = Date.now(),
): TerritorialHighlight {
  if (!isRecord(value)) throw new Error('Destaque territorial não provado');
  const h = value as unknown as TerritorialHighlight;
  const starts = h.starts_at ? Date.parse(h.starts_at) : null;
  const ends = h.ends_at ? Date.parse(h.ends_at) : null;
  if (
    !isProvenId(h.id) ||
    !TERRITORY_TYPES.has(h.territory_type) ||
    !isProvenId(h.territory_ref_id) ||
    !HIGHLIGHT_TYPES.has(h.highlight_type) ||
    !STATUSES.has(h.status) ||
    typeof h.title !== 'string' ||
    h.title.trim().length === 0 ||
    !Number.isInteger(h.position) ||
    h.position < 0 ||
    !optionalText(h.entity_id) ||
    !optionalText(h.subtitle) ||
    !optionalText(h.image_url) ||
    !optionalText(h.cta_label) ||
    !optionalText(h.cta_url) ||
    Boolean(h.cta_label) !== Boolean(h.cta_url) ||
    !validDateOrNull(h.starts_at) ||
    !validDateOrNull(h.ends_at) ||
    (starts !== null && ends !== null && starts >= ends) ||
    !validDateOrNull(h.created_at) ||
    !h.created_at ||
    !validDateOrNull(h.updated_at) ||
    !h.updated_at ||
    (expected &&
      (h.territory_type !== expected.territory_type ||
        h.territory_ref_id !== expected.territory_ref_id)) ||
    (onlyValid &&
      (h.status !== 'active' ||
        (starts !== null && starts > now) ||
        (ends !== null && ends <= now)))
  ) {
    throw new Error('Destaque territorial não provado');
  }
  return h;
}

export function proveHighlightList(
  value: unknown,
  query: HighlightQuery,
  now = Date.now(),
): TerritorialHighlight[] {
  if (!Array.isArray(value)) {
    throw new Error('Lista de destaques territoriais não provada');
  }
  const onlyValid = query.only_valid !== false;
  const seen = new Set<string>();
  return value.map((item) => {
    const highlight = proveHighlight(item, query, onlyValid, now);
    if (seen.has(highlight.id)) {
      throw new Error('Destaque territorial duplicado');
    }
    seen.add(highlight.id);
    return highlight;
  });
}

export function proveHighlightType(value: unknown): HighlightType {
  if (typeof value !== 'string' || !HIGHLIGHT_TYPES.has(value)) {
    throw new Error('Tipo de destaque não provado');
  }
  return value as HighlightType;
}

export function proveHighlightStatus(value: unknown): HighlightStatus {
  if (typeof value !== 'string' || !STATUSES.has(value)) {
    throw new Error('Status de destaque não provado');
  }
  return value as HighlightStatus;
}

export function proveHighlightDates(
  starts?: string | null,
  ends?: string | null,
): void {
  if (!validDateOrNull(starts) || !validDateOrNull(ends)) {
    throw new Error('Validade do destaque não provada');
  }
  if (starts && ends && Date.parse(starts) >= Date.parse(ends)) {
    throw new Error('Data de início deve ser anterior à data de fim');
  }
}
