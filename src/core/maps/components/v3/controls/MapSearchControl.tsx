/**
 * MapSearchControl - Controle de busca unificado para mapas
 *
 * - geocoding: busca endereços via camada territorial centralizada,
 *   como combobox APG (list autocomplete, seleção manual): foco fica
 *   no input, opção ativa via aria-activedescendant, setas com wrap,
 *   Home/End, Enter seleciona, Escape fecha, Tab fecha.
 *   Estados explícitos: idle | loading | results | not-found | error
 *   — erro de geocoding NÃO vira lista vazia silenciosa: mostra
 *   role=alert com retry; "não encontrado" é role=status.
 * - entity-filter: filtro client-side de entidades no mapa
 * - both: os dois, sem metade silenciosa
 *
 * Fail-closed (onda 331B): erro de geocoding nunca vira lista vazia,
 * coordenada só WGS84 provada (nunca 0,0/NaN/string) vira opção/flyTo,
 * tipo desconhecido não busca nada e contagem não provada não é afirmada.
 */
import { logger } from '@/shared/utils/logger';
import {
  useState,
  useCallback,
  useMemo,
  useRef,
  useEffect,
  useId,
  type KeyboardEvent,
} from 'react';
import { Search, X, Loader2, MapPin } from 'lucide-react';
import { Input } from '@/shared/components/ui/input';
import { cn } from '@/shared/utils/cn';
import { locationGeocodingService } from '@/core/location/services/LocationGeocodingService';
import type { SearchControlConfig } from './types';
import { matchesMapEntitySearch } from '../../../utils/mapMarkerSearch';
import { createSearchRequestGate, type SearchRequestGate } from './searchRequestGate';
interface GeoResult {
  id: string;
  label: string;
  sublabel: string;
  lat: number;
  lng: number;
}

type SearchStatus = 'idle' | 'loading' | 'results' | 'not-found' | 'error';

const SEARCH_TYPES = new Set(['geocoding', 'entity-filter', 'both']);
const DEFAULT_DEBOUNCE_MS = 300;

function provenText(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function provenCoordinate(lat: unknown, lng: unknown): boolean {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180 &&
    !(lat === 0 && lng === 0)
  );
}

function parseGeoResult(raw: unknown): GeoResult | null {
  if (!raw || typeof raw !== 'object') return null;
  const result = raw as Record<string, unknown>;
  const coordinates = result.coordinates as
    | Record<string, unknown>
    | null
    | undefined;
  const lat = coordinates?.latitude;
  const lng = coordinates?.longitude;
  if (!provenCoordinate(lat, lng)) return null;

  const providerAddress = result.providerAddress as
    | Record<string, unknown>
    | null
    | undefined;
  const systemAddress = result.systemAddress as
    | Record<string, unknown>
    | null
    | undefined;
  // Sem nome de lugar provado não há território a afirmar ("Local
  // encontrado" inventado escondia payload quebrado).
  const label =
    provenText(providerAddress?.street) ??
    provenText(systemAddress?.neighborhood) ??
    provenText(systemAddress?.city) ??
    provenText(result.displayAddress);
  if (!label) return null;

  const placeId = provenText(result.providerPlaceId);
  return {
    id: placeId ?? `${lat as number},${lng as number}`,
    label,
    sublabel: provenText(result.displayAddress) ?? '',
    lat: lat as number,
    lng: lng as number,
  };
}

/**
 * Lança em erro/payload não provado: quem chama mostra erro, nunca
 * "nenhum endereço". Vazio só quando o serviço comprovou vazio.
 */
async function searchGeocoding(query: string): Promise<GeoResult[]> {
  const results: unknown = await locationGeocodingService.geocode({
    query,
    country: 'BR',
    limit: 5,
  });
  if (!Array.isArray(results)) {
    throw new Error('Resposta de geocoding malformada');
  }
  const seen = new Set<string>();
  const proven: GeoResult[] = [];
  for (const raw of results) {
    const parsed = parseGeoResult(raw);
    if (!parsed || seen.has(parsed.id)) continue;
    seen.add(parsed.id);
    proven.push(parsed);
  }
  if (results.length > 0 && proven.length === 0) {
    throw new Error('Geocoding sem coordenada/território provados');
  }
  return proven;
}

interface MapSearchControlProps extends SearchControlConfig {
  onResultSelect?: (lat: number, lng: number) => void;
  onSearch?: (query: string) => void;
  entities?: Array<{
    title?: string;
    name?: string;
    metadata?: { category?: string };
  }>;
  className?: string;
}

export function MapSearchControl(props: MapSearchControlProps) {
  const {
    type,
    entityFilter,
    entities: entitiesProp = [],
    className,
  } = props;
  const placeholder = provenText(props.placeholder) ?? 'Buscar...';
  const onSearch =
    typeof props.onSearch === 'function' ? props.onSearch : undefined;
  const onResultSelect =
    typeof props.onResultSelect === 'function'
      ? props.onResultSelect
      : undefined;
  const debounceMs =
    typeof props.debounceMs === 'number' &&
    Number.isFinite(props.debounceMs) &&
    props.debounceMs >= 0
      ? props.debounceMs
      : DEFAULT_DEBOUNCE_MS;
  const typeProven = SEARCH_TYPES.has(type);
  const wantsEntities = type === 'entity-filter' || type === 'both';
  const wantsGeocoding = type === 'geocoding' || type === 'both';

  const [query, setQuery] = useState('');
  const [results, setResults] = useState<GeoResult[]>([]);
  const [status, setStatus] = useState<SearchStatus>('idle');
  const loading = status === 'loading';
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const searchGateRef = useRef<SearchRequestGate | null>(null);
  if (searchGateRef.current === null) {
    searchGateRef.current = createSearchRequestGate();
  }

  const uid = useId().replace(/:/g, '');
  const listboxId = `${uid}-listbox`;
  const optionId = useCallback((index: number) => `${uid}-option-${index}`, [uid]);

  const isGeocoding = wantsGeocoding;
  const popupOpen =
    isGeocoding &&
    open &&
    (status === 'results' || status === 'not-found' || status === 'error');

  const closePopup = useCallback(() => {
    setOpen(false);
    setActiveIndex(-1);
  }, []);

  // Desmontar: cancela o debounce pendente e torna obsoleta qualquer
  // busca em voo — resposta tardia não chama setState sem componente.
  useEffect(() => {
    const gate = searchGateRef.current;
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
      gate?.invalidate();
    };
  }, []);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        closePopup();
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [closePopup]);

  const runSearch = useCallback(async (value: string) => {
    const gate = searchGateRef.current;
    if (!gate) return;
    const token = gate.begin();
    setStatus('loading');
    setActiveIndex(-1);
    try {
      const found = await searchGeocoding(value);
      // Resposta de termo antigo não sobrescreve a busca atual.
      if (!gate.isCurrent(token)) return;
      setResults(found);
      setStatus(found.length > 0 ? 'results' : 'not-found');
      setOpen(true);
    } catch (error) {
      if (!gate.isCurrent(token)) return;
      logger.error('Erro ao buscar geocoding:', error);
      setResults([]);
      setStatus('error');
      setOpen(true);
    }
  }, []);

  const handleChange = useCallback(
    (value: string) => {
      setQuery(value);

      if (debounceRef.current) clearTimeout(debounceRef.current);

      if (!typeProven) return;

      if (!value.trim()) {
        searchGateRef.current?.invalidate();
        setStatus('idle');
        setResults([]);
        closePopup();
        onSearch?.('');
        return;
      }

      // Termo mudou: resposta em voo do termo antigo é obsoleta já
      // (onda 279), e resultado/erro anterior não fica selecionável.
      searchGateRef.current?.invalidate();
      setActiveIndex(-1);
      setResults([]);
      setStatus('idle');
      setOpen(false);

      debounceRef.current = setTimeout(() => {
        if (wantsEntities) onSearch?.(value);
        if (wantsGeocoding) void runSearch(value);
      }, debounceMs);
    },
    [typeProven, wantsEntities, wantsGeocoding, debounceMs, onSearch, runSearch, closePopup],
  );

  const handleSelect = useCallback(
    (result: GeoResult) => {
      if (!provenCoordinate(result.lat, result.lng)) return;
      // Busca em voo não reabre a lista depois da seleção.
      searchGateRef.current?.invalidate();
      setStatus('idle');
      setQuery(result.label);
      closePopup();
      setResults([]);
      onResultSelect?.(result.lat, result.lng);
    },
    [onResultSelect, closePopup],
  );

  const handleClear = useCallback(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    searchGateRef.current?.invalidate();
    setStatus('idle');
    setQuery('');
    setResults([]);
    closePopup();
    if (typeProven) onSearch?.('');
  }, [typeProven, onSearch, closePopup]);

  const handleRetry = useCallback(() => {
    if (!query.trim()) return;
    void runSearch(query);
  }, [query, runSearch]);

  const handleKeyDown = useCallback(
    (e: KeyboardEvent<HTMLInputElement>) => {
      if (!isGeocoding) return;
      const count = results.length;

      switch (e.key) {
        case 'ArrowDown': {
          if (count === 0) return;
          e.preventDefault();
          if (!popupOpen) {
            setOpen(true);
            setActiveIndex(0);
          } else {
            setActiveIndex((i) => (i + 1) % count);
          }
          break;
        }
        case 'ArrowUp': {
          if (count === 0) return;
          e.preventDefault();
          if (!popupOpen) {
            setOpen(true);
            setActiveIndex(count - 1);
          } else {
            setActiveIndex((i) => (i <= 0 ? count - 1 : i - 1));
          }
          break;
        }
        case 'Home': {
          if (!popupOpen || count === 0) return;
          e.preventDefault();
          setActiveIndex(0);
          break;
        }
        case 'End': {
          if (!popupOpen || count === 0) return;
          e.preventDefault();
          setActiveIndex(count - 1);
          break;
        }
        case 'Enter': {
          if (!popupOpen || activeIndex < 0) return;
          const result = results[activeIndex];
          if (!result) return;
          e.preventDefault();
          handleSelect(result);
          break;
        }
        case 'Escape': {
          if (popupOpen) {
            e.preventDefault();
            closePopup();
          } else if (query) {
            handleClear();
          }
          break;
        }
        case 'Tab': {
          // Não prende o foco: só fecha o popup e deixa o Tab seguir.
          if (popupOpen) closePopup();
          break;
        }
        default:
          break;
      }
    },
    [isGeocoding, results, popupOpen, activeIndex, query, handleSelect, handleClear, closePopup],
  );

  // null = contagem não provada (entities/filtro malformados): a UI diz
  // indisponível em vez de afirmar um número ou derrubar o mapa.
  const filteredCount = useMemo<number | null>(() => {
    if (!wantsEntities || !query.trim()) return null;
    if (!Array.isArray(entitiesProp)) return null;
    try {
      const filtered =
        typeof entityFilter === 'function'
          ? entityFilter(entitiesProp, query)
          : entitiesProp.filter(
              (e) => e && typeof e === 'object' && matchesMapEntitySearch(e, query),
            );
      return Array.isArray(filtered) ? filtered.length : null;
    } catch {
      return null;
    }
  }, [wantsEntities, entitiesProp, query, entityFilter]);

  return (
    <div ref={containerRef} className={cn('relative flex flex-col gap-2', className)}>
      <div className="relative w-64 md:w-80">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
        <Input
          type="text"
          placeholder={placeholder}
          value={query}
          onChange={(e) => handleChange(e.target.value)}
          onKeyDown={handleKeyDown}
          onFocus={() => {
            if (status === 'results' || status === 'not-found' || status === 'error') {
              setOpen(true);
            }
          }}
          className="pl-10 pr-10 bg-card border-border shadow-lg text-foreground placeholder:text-muted-foreground"
          aria-label={placeholder}
          autoComplete="off"
          {...{
                role: 'combobox' as const,
                'aria-expanded': popupOpen,
                'aria-controls': listboxId,
                'aria-haspopup': 'listbox' as const,
                'aria-autocomplete': 'list' as const,
                'aria-busy': loading,
                'aria-activedescendant':
                  popupOpen && activeIndex >= 0 ? optionId(activeIndex) : undefined,
              }}
        />
        {loading ? (
          <Loader2
            aria-hidden="true"
            className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 animate-spin text-muted-foreground"
          />
        ) : query ? (
          <button
            type="button"
            onClick={handleClear}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-muted-foreground transition-colors"
            aria-label="Limpar busca"
          >
            <X className="h-4 w-4" />
          </button>
        ) : null}
      </div>

      {!typeProven && (
        <div
          role="alert"
          className="bg-card border border-border rounded-lg px-3 py-2 text-sm text-foreground shadow-lg"
        >
          Busca indisponível.
        </div>
      )}

      {popupOpen && status === 'results' && (
        <div
          id={listboxId}
          className="absolute top-full mt-1 w-full bg-card border border-border rounded-xl shadow-xl overflow-hidden z-10"
          role="listbox"
          aria-label="Resultados da busca"
        >
          {results.map((r, index) => (
            <div
              key={r.id}
              id={optionId(index)}
              role="option"
              aria-selected={index === activeIndex}
              // mousedown (não click): seleciona antes do blur/fechar
              // por clique fora, e preventDefault mantém o foco no input.
              onMouseDown={(e) => {
                e.preventDefault();
                handleSelect(r);
              }}
              onClick={() => handleSelect(r)}
              onMouseEnter={() => setActiveIndex(index)}
              className={cn(
                'w-full flex items-start gap-2.5 px-3 py-2.5 transition-colors text-left cursor-pointer',
                index === activeIndex ? 'bg-accent' : 'hover:bg-accent',
              )}
            >
              <MapPin className="h-4 w-4 text-primary shrink-0 mt-0.5" />
              <div className="min-w-0">
                <p className="text-sm font-medium text-foreground truncate">{r.label}</p>
                {r.sublabel && <p className="text-xs text-muted-foreground truncate">{r.sublabel}</p>}
              </div>
            </div>
          ))}
        </div>
      )}

      {popupOpen && status === 'not-found' && (
        <div
          role="status"
          className="absolute top-full mt-1 w-full bg-card border border-border rounded-xl shadow-xl px-3 py-2.5 z-10 text-sm text-muted-foreground"
        >
          Nenhum local encontrado para “{query}”.
        </div>
      )}

      {popupOpen && status === 'error' && (
        <div
          role="alert"
          className="absolute top-full mt-1 w-full bg-card border border-destructive/30 rounded-xl shadow-xl px-3 py-2.5 z-10 text-sm text-foreground"
        >
          <p>Não foi possível buscar agora. Verifique a conexão e tente de novo.</p>
          <button
            type="button"
            onClick={handleRetry}
            className="mt-1.5 font-medium text-primary hover:text-primary underline underline-offset-2"
          >
            Tentar novamente
          </button>
        </div>
      )}

      {wantsEntities && query.trim() && (
        <div className="bg-card border border-border rounded-lg px-3 py-2 text-sm shadow-lg">
          {filteredCount === null ? (
            <span className="text-muted-foreground">Contagem indisponível</span>
          ) : (
            <>
              <span className="font-semibold text-foreground">{filteredCount}</span>
              <span className="text-muted-foreground ml-1">
                {filteredCount === 1 ? 'resultado' : 'resultados'}
              </span>
            </>
          )}
        </div>
      )}
    </div>
  );
}
