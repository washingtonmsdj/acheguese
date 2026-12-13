import { useId, useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import {
  BUSINESS_GROUP_LABELS,
  BUSINESSES,
  BUS_LINES,
  HOOD_LABELS,
  PLACE_TYPE_LABELS,
  PLACES,
  TERRITORY_DATA_EXPORTED_AT,
  type BusinessGroup,
  type HoodSlug,
  type PlaceType,
  type TerritoryBusiness,
  type TerritoryPlace,
} from "./nordeste/territoryContent";
import { countBusLinesByHood,
  filterBusLines, filterBusLinesByHood, groupBusLinesByHood, normalizeText, type BusHoodFilter } from "./nordeste/directoryUtils";
import { areaPath } from "./nordeste/areas";
import { StoreCard } from "./NordesteGastronomia";
import { KindIcon } from "./NordesteFoodUi";
import { SeeAll } from "./NordesteUi";
import { FOOD_CATEGORIES, FOOD_PLACES, foodKind } from "./nordeste/foodCatalog";

/* ── utilidades ─────────────────────────────────────────────── */
function telHref(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  return `tel:+55${digits}`;
}

function instagramHref(handle: string): string {
  return `https://www.instagram.com/${handle.replace(/^@/, "")}/`;
}

function formatDate(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

function Svg({ children }: { children: ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      {children}
    </svg>
  );
}
const PhoneIcon = () => (
  <Svg><path d="M5 4h3.5l1.8 4.5-2.3 1.4a11 11 0 0 0 6.1 6.1l1.4-2.3L20 15.5V19a1.5 1.5 0 0 1-1.6 1.5C10.4 20 4 13.6 3.5 5.6A1.5 1.5 0 0 1 5 4Z" /></Svg>
);
const InstaIcon = () => (
  <Svg><rect x="3.5" y="3.5" width="17" height="17" rx="5" /><circle cx="12" cy="12" r="3.8" /><circle cx="17.2" cy="6.8" r="0.6" /></Svg>
);
const GlobeIcon = () => (
  <Svg><circle cx="12" cy="12" r="8.5" /><path d="M3.5 12h17M12 3.5c2.5 2.6 3.6 5.5 3.6 8.5s-1.1 5.9-3.6 8.5c-2.5-2.6-3.6-5.5-3.6-8.5s1.1-5.9 3.6-8.5Z" /></Svg>
);
const PinIcon = () => (
  <Svg><path d="M19 10.2c0 5-7 10.3-7 10.3s-7-5.3-7-10.3a7 7 0 1 1 14 0Z" /><circle cx="12" cy="10" r="2.2" /></Svg>
);
const SearchIcon = () => (
  <Svg><circle cx="10.5" cy="10.5" r="6.5" /><path d="m15.5 15.5 5 5" /></Svg>
);
const CloseIcon = () => <Svg><path d="M6 6l12 12M18 6 6 18" /></Svg>;

/* ── ações de contato (só aparecem com dado verificado) ─────── */
function ContactActions({ phone, instagram, website, name }: {
  phone: string; instagram: string; website: string; name: string;
}) {
  if (!phone && !instagram && !website) {
    return <p className="nh-card-nocontact">Contato ainda não verificado.</p>;
  }
  return (
    <div className="nh-card-actions">
      {phone ? (
        <a className="nh-action nh-action--primary" href={telHref(phone)} aria-label={`Ligar para ${name}: ${phone}`}>
          <PhoneIcon />
          <span>{phone}</span>
        </a>
      ) : null}
      {instagram ? (
        <a className="nh-action" href={instagramHref(instagram)} target="_blank" rel="noopener noreferrer" aria-label={`Instagram de ${name} (abre em nova aba)`} title="Instagram">
          <InstaIcon />
          <span>Instagram</span>
        </a>
      ) : null}
      {website ? (
        <a className="nh-action" href={website} target="_blank" rel="noopener noreferrer" aria-label={`Site de ${name} (abre em nova aba)`} title="Site">
          <GlobeIcon />
          <span>Site</span>
        </a>
      ) : null}
    </div>
  );
}

function HoodTag({ hood }: { hood: HoodSlug }) {
  return <span className={`nh-hood-tag nh-hood-tag--${hood}`}>{HOOD_LABELS[hood]}</span>;
}

/** Grupo de botões de filtro (aria-pressed), roláveis no celular. */
function FilterChips<T extends string>({ label, options, value, onChange, counts }: {
  label: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (next: T) => void;
  counts?: Partial<Record<T, number>>;
}) {
  return (
    <div className="nh-chips" role="group" aria-label={label}>
      {options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          className="nh-chip"
          aria-pressed={value === opt.value}
          disabled={counts?.[opt.value] === 0 && value !== opt.value}
          onClick={() => onChange(opt.value)}
        >
          {opt.label}
          {counts && counts[opt.value] !== undefined ? (
            <span className="nh-chip-count">{counts[opt.value]}</span>
          ) : null}
        </button>
      ))}
    </div>
  );
}

/* ── Serviços do bairro ─────────────────────────────────────── */
const PLACE_TYPE_ORDER: readonly PlaceType[] = ["saude", "seguranca", "social", "educacao", "transporte", "cultura"];
const PLACES_PREVIEW = 6;

function PlaceCard({ place }: { place: TerritoryPlace }) {
  return (
    <li className="nh-card nh-card--place">
      <div className="nh-card-meta">
        <span className="nh-card-kind">{place.kind}</span>
        <HoodTag hood={place.hood} />
      </div>
      <h3 className="nh-card-title">{place.name}</h3>
      {place.address ? (
        <p className="nh-card-addr"><PinIcon />{place.address}</p>
      ) : null}
      <ContactActions phone={place.phone} instagram={place.instagram} website={place.website} name={place.name} />
    </li>
  );
}

/** Números nacionais de emergência (gratuitos, 24h). */
const EMERGENCY_NUMBERS = [
  { number: "192", label: "SAMU" },
  { number: "193", label: "Bombeiros" },
  { number: "190", label: "Polícia Militar" },
  { number: "199", label: "Defesa Civil" },
  { number: "180", label: "Central da Mulher" },
] as const;

export function ServicesSection({ preview = false, type: controlledType, onTypeChange, busQuery: controlledBusQuery, onBusQueryChange, busHood: controlledBusHood, onBusHoodChange }: {
  preview?: boolean;
  /** Controlado pela URL na página de área (?tipo=transporte&linha=lapa): link compartilhável. */
  type?: PlaceType;
  onTypeChange?: (next: PlaceType) => void;
  busQuery?: string;
  onBusQueryChange?: (next: string) => void;
  busHood?: BusHoodFilter;
  onBusHoodChange?: (next: BusHoodFilter) => void;
}) {
  const [internalType, setInternalType] = useState<PlaceType>("saude");
  const [expanded, setExpanded] = useState(false);
  const [internalBusQuery, setInternalBusQuery] = useState("");
  const [internalBusHood, setInternalBusHood] = useState<BusHoodFilter>("todos");
  const type = controlledType ?? internalType;
  const busQuery = controlledBusQuery ?? internalBusQuery;
  const setType = (next: PlaceType) => { setInternalType(next); onTypeChange?.(next); };
  const setBusQuery = (next: string) => { setInternalBusQuery(next); onBusQueryChange?.(next); };
  const busHood = controlledBusHood ?? internalBusHood;
  const setBusHood = (next: BusHoodFilter) => { setInternalBusHood(next); onBusHoodChange?.(next); };
  const listId = useId();
  const busSearchId = useId();

  const counts = useMemo(() => {
    const c: Partial<Record<PlaceType, number>> = {};
    for (const p of PLACES) c[p.type] = (c[p.type] ?? 0) + 1;
    return c;
  }, []);

  const items = useMemo(() => PLACES.filter((p) => p.type === type), [type]);
  const visible = expanded ? items : items.slice(0, PLACES_PREVIEW);
  const searchedBusLines = useMemo(() => filterBusLines(BUS_LINES, busQuery), [busQuery]);
  const busLines = useMemo(() => filterBusLinesByHood(searchedBusLines, busHood), [searchedBusLines, busHood]);
  const busHoodCounts = useMemo(() => countBusLinesByHood(searchedBusLines), [searchedBusLines]);
  const busHoodOptions = useMemo(
    () => [
      { value: "todos" as BusHoodFilter, label: "Todos os bairros" },
      ...groupBusLinesByHood(BUS_LINES).map((g) => ({ value: g.hood as BusHoodFilter, label: g.label })),
    ],
    [],
  );

  return (
    <section id="servicos" className="nh-section nh-services" aria-labelledby="nh-services-title">
      <div className="nh-container">
        <div className="nh-section-head">
          <p className="nh-eyebrow">Utilidade pública</p>
          <h2 id="nh-services-title">Serviços do bairro</h2>
          <p className="nh-section-lead">
            Postos de saúde, segurança, escolas, assistência social e transporte
            do Complexo — com endereço e telefone quando confirmados.
          </p>
        </div>

        <ul className="nh-emergency" aria-label="Telefones de emergência">
          {EMERGENCY_NUMBERS.map((item) => (
            <li key={item.number}>
              <a href={`tel:${item.number}`} className="nh-emergency-item" aria-label={`Ligar para ${item.label}: ${item.number}`}>
                <span className="nh-emergency-num">{item.number}</span>
                <span className="nh-emergency-label">{item.label}</span>
              </a>
            </li>
          ))}
        </ul>

        <FilterChips
          label="Tipo de serviço"
          value={type}
          counts={counts}
          onChange={(next) => { setType(next); setExpanded(false); }}
          options={PLACE_TYPE_ORDER.map((t) => ({ value: t, label: PLACE_TYPE_LABELS[t] }))}
        />

        <ul id={listId} className={`nh-card-grid${preview ? " nh-preview-list" : ""}`} aria-live="polite">
          {visible.map((place) => <PlaceCard key={place.id} place={place} />)}
        </ul>

        {preview ? (
          <SeeAll to={areaPath("servicos")}>Ver todos os {PLACES.length} serviços e espaços</SeeAll>
        ) : items.length > PLACES_PREVIEW ? (
          <button type="button" className="nh-more" aria-controls={listId} aria-expanded={expanded} onClick={() => setExpanded((v) => !v)}>
            {expanded ? "Mostrar menos" : `Ver todos (${items.length})`}
          </button>
        ) : null}

        {type === "transporte" && !preview ? (
          <div className="nh-bus">
            <h3 className="nh-bus-title">Linhas que atendem o Complexo</h3>
            <label className="nh-bus-search" htmlFor={busSearchId}>
              <span>Buscar linha ou destino</span>
              <input id={busSearchId} type="search" value={busQuery} onChange={(e) => setBusQuery(e.target.value)} placeholder="Ex.: 0140, Lapa, Pituba" autoComplete="off" />
            </label>
            <FilterChips label="Bairro atendido pelas linhas" value={busHood} counts={busHoodCounts} onChange={setBusHood} options={busHoodOptions} />
            <p className="nh-bus-count" aria-live="polite">{busLines.length} de {BUS_LINES.length} linhas</p>
            {busQuery || busHood !== "todos" ? (
              <button type="button" className="nh-more" onClick={() => { setBusQuery(""); setBusHood("todos"); }}>Limpar busca e bairro</button>
            ) : null}
            {busLines.length === 0 ? <p className="nh-bus-empty">Nenhuma linha encontrada para essa busca nesse bairro. Confira o código, o destino ou limpe o filtro.</p> : null}
            {groupBusLinesByHood(busLines).map((group) => (
              <div key={group.hood} className="nh-bus-group">
                <h4 className="nh-bus-group-title">
                  {group.label} <span>({group.lines.length})</span>
                </h4>
                <ul className="nh-bus-list">
                  {group.lines.map((line) => (
                    <li key={line.id} className="nh-bus-item">
                      <span className="nh-bus-code">{line.code.replace(" do BRT", "")}</span>
                      <span className="nh-bus-route">{line.route}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
            <p className="nh-bus-note">Horários mudam: confira no app da Semob ou no Moovit antes de sair.</p>
          </div>
        ) : null}
      </div>
    </section>
  );
}

/* ── Diretório de comércio ──────────────────────────────────── */
export type HoodFilter = HoodSlug | "todos";
export type GroupFilter = BusinessGroup | "todos";
const PAGE_SIZE = 12;
const GROUP_ORDER: readonly BusinessGroup[] = ["comer", "mercado", "saude", "beleza", "casa", "educacao", "servicos"];
const HOOD_ORDER: readonly HoodSlug[] = ["nordeste-de-amaralina", "santa-cruz", "vale-das-pedrinhas", "chapada-do-rio-vermelho"];

const SEARCH_INDEX = BUSINESSES.map((b) => ({
  business: b,
  haystack: normalizeText(`${b.name} ${b.category} ${BUSINESS_GROUP_LABELS[b.group]} ${b.address}`),
}));

function BusinessCard({ business }: { business: TerritoryBusiness }) {
  return (
    <li className="nh-card nh-card--biz">
      <div className="nh-card-meta">
        <span className="nh-card-kind">{business.category}</span>
        <HoodTag hood={business.hood} />
      </div>
      <h3 className="nh-card-title">{business.name}</h3>
      {business.address ? (
        <p className="nh-card-addr"><PinIcon />{business.address}</p>
      ) : null}
      <ContactActions phone={business.phone} instagram={business.instagram} website={business.website} name={business.name} />
    </li>
  );
}

export function BusinessDirectory({ query, onQueryChange, hood, onHoodChange, group, onGroupChange }: {
  query: string;
  onQueryChange: (q: string) => void;
  hood: HoodFilter;
  onHoodChange: (h: HoodFilter) => void;
  group: GroupFilter;
  onGroupChange: (g: GroupFilter) => void;
}) {
  const setGroup = onGroupChange;
  const [limit, setLimit] = useState(PAGE_SIZE);
  const inputId = useId();
  const listId = useId();

  const results = useMemo(() => {
    const terms = normalizeText(query).split(/\s+/).filter(Boolean);
    return SEARCH_INDEX.filter(({ business, haystack }) => {
      if (group !== "todos" && business.group !== group) return false;
      if (hood !== "todos" && business.hood !== hood && business.hood !== "complexo") return false;
      return terms.every((t) => haystack.includes(t));
    }).map((r) => r.business);
  }, [query, group, hood]);

  const visible = results.slice(0, limit);
  const hasFilters = query.trim() !== "" || group !== "todos" || hood !== "todos";

  const resetPaging = () => setLimit(PAGE_SIZE);

  return (
    <section id="comercio" className="nh-section nh-directory" aria-labelledby="nh-directory-title">
      <div className="nh-container">
        <div className="nh-section-head">
          <p className="nh-eyebrow">Comércio local</p>
          <h2 id="nh-directory-title">Compre de quem está perto</h2>
          <p className="nh-section-lead">
            {BUSINESSES.length} empresas do Complexo com dados verificados. Busque
            pelo nome ou pelo que você precisa.
          </p>
        </div>

        <form className="nh-dir-search" role="search" onSubmit={(e) => e.preventDefault()}>
          <label htmlFor={inputId} className="nh-sr-only">Buscar no comércio local</label>
          <SearchIcon />
          <input
            id={inputId}
            type="search"
            inputMode="search"
            autoComplete="off"
            placeholder="Ex.: farmácia, pizza, material de construção"
            value={query}
            onChange={(e) => { onQueryChange(e.target.value); resetPaging(); }}
          />
          {query ? (
            <button type="button" className="nh-dir-clear" aria-label="Limpar busca" onClick={() => { onQueryChange(""); resetPaging(); }}>
              <CloseIcon />
            </button>
          ) : null}
        </form>

        <FilterChips<HoodFilter>
          label="Filtrar por bairro"
          value={hood}
          onChange={(next) => { onHoodChange(next); resetPaging(); }}
          options={[{ value: "todos", label: "Todos os bairros" }, ...HOOD_ORDER.map((h) => ({ value: h, label: HOOD_LABELS[h] }))]}
        />
        <FilterChips<GroupFilter>
          label="Filtrar por categoria"
          value={group}
          onChange={(next) => { setGroup(next); resetPaging(); }}
          options={[{ value: "todos", label: "Tudo" }, ...GROUP_ORDER.map((g) => ({ value: g, label: BUSINESS_GROUP_LABELS[g] }))]}
        />

        <div className="nh-dir-status">
          <p role="status" aria-live="polite">
            {results.length === 0
              ? "Nenhuma empresa encontrada."
              : `${results.length} ${results.length === 1 ? "empresa" : "empresas"}`}
          </p>
          {hasFilters ? (
            <button type="button" className="nh-link-btn" onClick={() => { onQueryChange(""); onHoodChange("todos"); setGroup("todos"); resetPaging(); }}>
              Limpar filtros
            </button>
          ) : null}
        </div>

        {results.length > 0 ? (
          <ul id={listId} className="nh-card-grid">
            {visible.map((b) => <BusinessCard key={b.id} business={b} />)}
          </ul>
        ) : (
          <div className="nh-empty">
            <p>Ainda não temos essa empresa verificada. Tente outra palavra ou outro bairro.</p>
            <a href="/contato">Conhece um negócio daqui? Indique para a gente</a>
          </div>
        )}

        {results.length > limit ? (
          <button type="button" className="nh-more" aria-controls={listId} onClick={() => setLimit((l) => l + PAGE_SIZE)}>
            Mostrar mais ({results.length - limit} restantes)
          </button>
        ) : null}

        <p className="nh-data-note">
          Dados verificados com fonte pela equipe Achegue-se · atualizado em {formatDate(TERRITORY_DATA_EXPORTED_AT)}.
          Algo errado ou faltando? <a href="/contato">Avise a gente</a>.
        </p>
      </div>
    </section>
  );
}


/* ── Prévia do comércio (home) ──────────────────────────────── */
const PREVIEW_PICK = 6;

/** Uma empresa de cada categoria, para mostrar a variedade do comércio. */
const BUSINESS_SAMPLE: TerritoryBusiness[] = (() => {
  const picked: TerritoryBusiness[] = [];
  for (const g of GROUP_ORDER) {
    const b = BUSINESSES.find((x) => x.group === g && x.hood !== "complexo" && (x.phone || x.instagram));
    if (b) picked.push(b);
    if (picked.length === PREVIEW_PICK) break;
  }
  return picked;
})();

export function BusinessPreview() {
  const groupCounts = useMemo(() => {
    const c: Partial<Record<BusinessGroup, number>> = {};
    for (const b of BUSINESSES) c[b.group] = (c[b.group] ?? 0) + 1;
    return c;
  }, []);
  return (
    <section id="comercio" className="nh-section nh-directory" aria-labelledby="nh-directory-title">
      <div className="nh-container">
        <div className="nh-section-head">
          <p className="nh-eyebrow">Comércio local</p>
          <h2 id="nh-directory-title">Compre de quem está perto</h2>
          <p className="nh-section-lead">
            {BUSINESSES.length} empresas do Complexo com dados verificados. Escolha uma
            categoria ou veja todas.
          </p>
        </div>
        <nav className="nh-chips" aria-label="Categorias do comércio">
          {GROUP_ORDER.map((g) => (
            <Link key={g} className="nh-chip" to={areaPath("comercio", { grupo: g })}>
              {BUSINESS_GROUP_LABELS[g]}
              <span className="nh-chip-count">{groupCounts[g] ?? 0}</span>
            </Link>
          ))}
        </nav>
        <ul className="nh-card-grid nh-preview-list">
          {BUSINESS_SAMPLE.map((b) => <BusinessCard key={b.id} business={b} />)}
        </ul>
        <SeeAll to={areaPath("comercio")}>Ver todas as {BUSINESSES.length} empresas</SeeAll>
      </div>
    </section>
  );
}

/* ── Oportunidades abertas ──────────────────────────────────── */
const OPPORTUNITY_LABELS: Record<string, string> = {
  curso: "Curso",
  programa: "Programa",
  beneficio: "Benefício",
};

export function OpportunitiesSection({ preview = false }: { preview?: boolean }) {
  const all = PLACES.filter((p) => p.opportunity);
  const items = preview ? all.slice(0, 3) : all;
  if (items.length === 0) return null;
  return (
    <section id="oportunidades" className="nh-section nh-opps" aria-labelledby="nh-opps-title">
      <div className="nh-container">
        <div className="nh-section-head">
          <p className="nh-eyebrow">Oportunidades</p>
          <h2 id="nh-opps-title">Cursos e programas gratuitos</h2>
          <p className="nh-section-lead">
            Iniciativas do território com inscrições ou atividades abertas. Confirme
            vagas e horários direto com cada organização.
          </p>
        </div>
        <ul className="nh-card-grid nh-card-grid--opps">
          {items.map((p) => (
            <li key={p.id} className="nh-card nh-card--opp">
              <div className="nh-card-meta">
                <span className="nh-opp-badge">{OPPORTUNITY_LABELS[p.opportunity] ?? p.opportunity}</span>
                <HoodTag hood={p.hood} />
              </div>
              <h3 className="nh-card-title">{p.name}</h3>
              {p.address ? <p className="nh-card-addr"><PinIcon />{p.address}</p> : null}
              <ContactActions phone={p.phone} instagram={p.instagram} website={p.website} name={p.name} />
            </li>
          ))}
        </ul>
        {preview ? <SeeAll to={areaPath("oportunidades")}>Ver todas as oportunidades</SeeAll> : null}
      </div>
    </section>
  );
}


/* ── Gastronomia ────────────────────────────────────────────── */
const FOOD_PREVIEW = 6;

export function GastronomySection({ preview = false }: { preview?: boolean }) {
  const places = preview ? FOOD_PLACES.slice(0, FOOD_PREVIEW) : FOOD_PLACES;
  if (FOOD_PLACES.length === 0) return null;
  return (
    <section id="gastronomia" className="nh-section nh-food" aria-labelledby="nh-food-title">
      <div className="nh-container">
        <div className="nh-section-head">
          <p className="nh-eyebrow">Gastronomia</p>
          <h2 id="nh-food-title">Peça do bairro, direto de quem faz</h2>
          <p className="nh-section-lead">
            {FOOD_PLACES.length} lugares do Complexo: pizza, acarajé, açaí, marmita e muito mais.
            Escolha o lugar, monte o pedido e envie pelo WhatsApp.
          </p>
        </div>
        <nav className="nh-food-pills" aria-label="Tipos de comida">
          {FOOD_CATEGORIES.map(({ category, count }) => (
            <Link key={category} to={areaPath("gastronomia", { tipo: category })} className="nh-food-pill">
              <KindIcon category={category} size={18} />
              <span>{foodKind(category).short}</span>
              <small>{count}</small>
            </Link>
          ))}
        </nav>
        <ul className={`nh-fd-grid nh-food-grid${preview ? " nh-preview-list" : ""}`}>
          {places.map((p) => <StoreCard key={p.id} place={p} origin={null} />)}
        </ul>
        {preview ? <SeeAll to={areaPath("gastronomia")}>Ver todos os {FOOD_PLACES.length} lugares para comer</SeeAll> : null}
      </div>
    </section>
  );
}

