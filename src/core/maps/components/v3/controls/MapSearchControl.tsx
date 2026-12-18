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

/**
 * Propaga erro do provedor: quem chama decide o estado (error ≠ []).
 * Lista vazia aqui significa só "nenhum local encontrado".
 */
async function searchGeocoding(query: string): Promise<GeoResult[]> {
  const results = await locationGeocodingService.geocode({
    query,
    country: 'BR',
    limit: 5,
  });

  return results.map((result) => ({
    id: result.providerPlaceId ?? `${result.coordinates.latitude},${result.coordinates.longitude}`,
    label:
      result.providerAddress.street ||
      result.systemAddress.neighborhood ||
      result.systemAddress.city ||
      'Local encontrado',
    sublabel: result.displayAddress,
    lat: result.coordinates.latitude,
    lng: result.coordinates.longitude,
  }));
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

export function MapSearchControl({
  type,
  placeholder = 'Buscar...',
  onSearch,
  onResultSelect,
  entityFilter,
  entities = [],
  debounceMs = 300,
  className,
}: MapSearchControlProps) {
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

  const isGeocoding = type !== 'entity-filter';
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

      if (type === 'entity-filter') {
        debounceRef.current = setTimeout(() => onSearch?.(value), debounceMs);
        return;
      }
      // both: filtra entidades (onSearch) E busca geocoding.
      if (type !== 'geocoding') onSearch?.(value);

      debounceRef.current = setTimeout(() => {
        void runSearch(value);
      }, debounceMs);
    },
    [type, debounceMs, onSearch, runSearch, closePopup],
  );

  const handleSelect = useCallback(
    (result: GeoResult) => {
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
    onSearch?.('');
  }, [onSearch, closePopup]);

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

  const filteredEntities = useMemo(() => {
    if (type !== 'entity-filter' || !query.trim()) return entities;
    if (entityFilter) return entityFilter(entities, query);
    return entities.filter((e) => matchesMapEntitySearch(e, query));
  }, [type, entities, query, entityFilter]);

  return (
    <div ref={containerRef} className={cn('relative flex flex-col gap-2', className)}>
      <div className="relative w-64 md:w-80">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-500 pointer-events-none" />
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
          className="pl-10 pr-10 bg-white border-gray-200 shadow-lg text-gray-900 placeholder:text-gray-400"
          aria-label={placeholder}
          autoComplete="off"
          {...(isGeocoding
            ? {
                role: 'combobox' as const,
                'aria-expanded': popupOpen,
                'aria-controls': listboxId,
                'aria-haspopup': 'listbox' as const,
                'aria-autocomplete': 'list' as const,
                'aria-busy': loading,
                'aria-activedescendant':
                  popupOpen && activeIndex >= 0 ? optionId(activeIndex) : undefined,
              }
            : {})}
        />
        {loading ? (
          <Loader2
            aria-hidden="true"
            className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 animate-spin text-gray-400"
          />
        ) : query ? (
          <button
            type="button"
            onClick={handleClear}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 transition-colors"
            aria-label="Limpar busca"
          >
            <X className="h-4 w-4" />
          </button>
        ) : null}
      </div>

      {popupOpen && status === 'results' && (
        <div
          id={listboxId}
          className="absolute top-full mt-1 w-full bg-white border border-gray-200 rounded-xl shadow-xl overflow-hidden z-10"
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
              onMouseEnter={() => setActiveIndex(index)}
              className={cn(
                'w-full flex items-start gap-2.5 px-3 py-2.5 transition-colors text-left cursor-pointer',
                index === activeIndex ? 'bg-blue-50' : 'hover:bg-blue-50',
              )}
            >
              <MapPin className="h-4 w-4 text-blue-600 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <p className="text-sm font-medium text-gray-900 truncate">{r.label}</p>
                {r.sublabel && <p className="text-xs text-gray-500 truncate">{r.sublabel}</p>}
              </div>
            </div>
          ))}
        </div>
      )}

      {popupOpen && status === 'not-found' && (
        <div
          role="status"
          className="absolute top-full mt-1 w-full bg-white border border-gray-200 rounded-xl shadow-xl px-3 py-2.5 z-10 text-sm text-gray-600"
        >
          Nenhum local encontrado para “{query}”.
        </div>
      )}

      {popupOpen && status === 'error' && (
        <div
          role="alert"
          className="absolute top-full mt-1 w-full bg-white border border-red-200 rounded-xl shadow-xl px-3 py-2.5 z-10 text-sm text-gray-900"
        >
          <p>Não foi possível buscar agora. Verifique a conexão e tente de novo.</p>
          <button
            type="button"
            onClick={handleRetry}
            className="mt-1.5 font-medium text-blue-700 hover:text-blue-800 underline underline-offset-2"
          >
            Tentar novamente
          </button>
        </div>
      )}

      {type === 'entity-filter' && query.trim() && (
        <div className="bg-white border border-gray-200 rounded-lg px-3 py-2 text-sm shadow-lg">
          <span className="font-semibold text-gray-900">{filteredEntities.length}</span>
          <span className="text-gray-600 ml-1">
            {filteredEntities.length === 1 ? 'resultado' : 'resultados'}
          </span>
        </div>
      )}
    </div>
  );
}
