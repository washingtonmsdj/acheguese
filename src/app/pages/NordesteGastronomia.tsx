import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import { DistanceBadge, KindIcon, Line, OpenBadge } from "./NordesteFoodUi";
import { ArrowIcon, SearchIcon } from "./NordesteUi";
import {
  FOOD_CATEGORIES,
  FOOD_HOODS,
  FOOD_PLACES,
  HAS_HOURS,
  MENU_COUNT,
  WHATS_COUNT,
  filterFood,
  findPlaceById,
  foodKind,
  formatDateBR,
  formatDistance,
  hasMenu,
  knownFoodCategory,
  knownFoodHood,
  openStatus,
  placeDistance,
  placePath,
  whatsappHref,
  type FoodPlace,
  type FoodSort,
  type GeoPoint,
} from "./nordeste/foodCatalog";
import { foodCover } from "./nordeste/foodCovers";
import { FOOD_ICONS as I } from "./nordeste/foodIcons";
import { HOOD_LABELS, TERRITORY_DATA_EXPORTED_AT, type HoodSlug } from "./nordeste/territoryContent";
import { COMMUNITY_NAME } from "./nordeste/territoryMeta";
import { LAUNCH_URLS } from "@/core/routing/config/territory";
import { useFavorites } from "./nordeste/useFavorites";
import { useVisitorLocation } from "./nordeste/useVisitorLocation";
import "./NordesteGastronomia.css";

/* categorias da hero: "Todos" + tipos */
const CATEGORY_ITEMS: { key: string; category: FoodPlace["category"] | null; label: string; count: number }[] = [
  { key: "todos", category: null, label: "Todos", count: FOOD_PLACES.length },
  ...FOOD_CATEGORIES.map(({ category, count }) => ({ key: category, category, label: foodKind(category).short, count })),
];
/* ── loja (cartão do estabelecimento) ── */
/** Salvar/desmarcar um lugar. O estado vai em aria-pressed; o nome acessível fica estável. */
export function SaveButton({ place, className = "nh-st-save", withLabel = false }: { place: FoodPlace; className?: string; withLabel?: boolean }) {
  const { isSaved, toggle } = useFavorites();
  const saved = isSaved(place.id);
  return (
    <button
      type="button"
      className={`${className}${saved ? " is-saved" : ""}`}
      aria-pressed={saved}
      aria-label={`Salvar ${place.name}`}
      title={saved ? "Salvo neste aparelho" : "Salvar neste aparelho"}
      onClick={() => toggle(place.id)}
    >
      <Line d={I.heart} size={withLabel ? 18 : 20} />
      {withLabel ? <span aria-hidden="true">{saved ? "Salvo" : "Salvar"}</span> : null}
    </button>
  );
}

/**
 * Cartão de um lugar. O nome (h3) leva à página do lugar e o link cobre o cartão inteiro;
 * o pedido pelo WhatsApp e o "salvar" ficam por cima, como ações próprias.
 */
export function StoreCard({ place, origin, showHood = true }: { place: FoodPlace; origin: GeoPoint | null; showHood?: boolean }) {
  const menu = hasMenu(place);
  const known = openStatus(place.hours) !== "sem-horario";
  return (
    <li className="nh-st">
      <div className="nh-st-media" aria-hidden="true">
        <img src={foodCover(place.category)} alt="" width="640" height="480" loading="lazy" decoding="async" />
        <span className="nh-st-pill">{foodKind(place.category).short}</span>
      </div>
      <div className="nh-st-body">
        <h3 className="nh-st-name">
          <Link to={placePath(place)} className="nh-st-link">{place.name}</Link>
        </h3>
        <p className="nh-st-meta">{foodKind(place.category).short}{showHood ? ` · ${place.hoodLabel}` : ""}</p>
        {place.address ? <p className="nh-st-addr">{place.address}</p> : null}
        {menu || origin || known ? (
          <p className="nh-fd-badges nh-st-badges">
            {menu ? <span className="nh-fd-badge nh-fd-badge--menu"><Line d={I.book} size={13} />Cardápio online</span> : null}
            <DistanceBadge place={place} origin={origin} />
            {known ? <OpenBadge place={place} /> : null}
          </p>
        ) : null}
      </div>
      <div className="nh-st-actions">
        {place.whatsapp ? (
          <a
            className="nh-st-cta nh-st-cta--whats"
            href={whatsappHref(place.whatsapp, place.name)}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Pedir pelo WhatsApp: ${place.name} (abre o WhatsApp)`}
          >
            <Line d={I.whats} size={17} /> Pede no WhatsApp
          </a>
        ) : (
          /* o cartão inteiro já é o link; aqui só a indicação visual */
          <span className="nh-st-cta nh-st-cta--more" aria-hidden="true">Ver detalhes <ArrowIcon /></span>
        )}
      </div>
      <SaveButton place={place} />
    </li>
  );
}

const STEPS = [
  { icon: I.store, title: "Escolha o lugar", text: "Veja quem está perto e o que serve." },
  { icon: I.bag, title: "Monte o pedido", text: "Itens, adicionais e observações." },
  { icon: I.whats, title: "Envie pelo WhatsApp", text: "Direto para o estabelecimento, sem intermediário." },
];

/* ── página ── */
export function GastronomyPage() {
  const [params, setParams] = useSearchParams();
  const searchId = useId();
  const { geo, locate, clear } = useVisitorLocation();
  const origin = geo.status === "ok" ? geo.origin : null;
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [view, setView] = useState<"grid" | "list">("grid");

  const q = params.get("q") ?? "";
  // `?tipo=` variante (sem acento/caixa) acende o chip canônico; tipo
  // desconhecido fica cru, sem chip aceso e sem casar nada no filtro.
  const rawKind = params.get("tipo") ?? "";
  const kind = knownFoodCategory(rawKind) ?? rawKind;
  // `?bairro=` variante (caixa alta/rótulo) acende o chip canônico; bairro
  // desconhecido fica cru, sem chip aceso e sem casar nada no filtro.
  const rawHood = params.get("bairro") ?? "";
  const hood = knownFoodHood(rawHood) ?? rawHood;
  const onlyWhats = params.get("whats") === "1";
  const onlyInsta = params.get("insta") === "1";
  const onlyOpen = params.get("aberto") === "1" && HAS_HOURS;
  const onlyMenu = params.get("cardapio") === "1" && MENU_COUNT > 0;
  const { saved } = useFavorites();
  const onlySaved = params.get("salvos") === "1";
  const rawSort = params.get("ordem");
  const sort: FoodSort = rawSort === "bairro" ? "bairro" : rawSort === "perto" && origin ? "perto" : "az";

  const set = useCallback(
    (patch: Record<string, string | null>) => {
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          Object.entries(patch).forEach(([k, v]) => {
            if (v) next.set(k, v);
            else next.delete(k);
          });
          return next;
        },
        { replace: true },
      );
    },
    [setParams],
  );

  const results = useMemo(() => {
    const out = filterFood(FOOD_PLACES, { q, kind, hood, onlyWhats, onlyInsta, onlyOpen, sort, origin });
    return out.filter((p) => (!onlyMenu || hasMenu(p)) && (!onlySaved || saved.includes(p.id)));
  }, [q, kind, hood, onlyWhats, onlyInsta, onlyOpen, onlyMenu, onlySaved, saved, sort, origin]);
  const hasFilters = Boolean(q || kind || hood || onlyWhats || onlyInsta || onlyOpen || onlyMenu || onlySaved);
  const activeFilterCount = [kind, hood, onlyWhats, onlyInsta, onlyOpen, onlyMenu, onlySaved].filter(Boolean).length;
  const savedPlaces = useMemo(() => FOOD_PLACES.filter((p) => saved.includes(p.id)), [saved]);
  const clearFilters = () => set({ q: null, tipo: null, bairro: null, whats: null, insta: null, aberto: null, cardapio: null, salvos: null });
  const filterProps: FilterGroupsProps = { kind, hood, onlyWhats, onlyInsta, onlyOpen, onlyMenu, onlySaved, savedCount: saved.length, set };
  const nearestDist = useMemo(() => {
    if (!origin) return null;
    const ds = FOOD_PLACES.map((p) => placeDistance(p, origin)).filter((d): d is number => d !== null);
    return ds.length ? Math.min(...ds) : null;
  }, [origin]);
  const byHood = useMemo(() => {
    const groups: { hood: HoodSlug; places: FoodPlace[] }[] = [];
    FOOD_HOODS.forEach((h) => {
      const places = results.filter((p) => p.hood === h);
      if (places.length) groups.push({ hood: h, places });
    });
    return groups;
  }, [results]);
  const withMenu = useMemo(() => FOOD_PLACES.filter(hasMenu), []);
  const locateNow = () => locate(() => set({ ordem: "perto" }));
  const stopLocation = () => {
    clear();
    if (rawSort === "perto") set({ ordem: null });
  };

  /* links antigos (?lugar=ID) levam para a página do estabelecimento */
  const legacy = Number(params.get("lugar")) || null;
  const legacyPlace = legacy ? findPlaceById(legacy) : null;
  if (legacyPlace) return <Navigate to={placePath(legacyPlace)} replace />;

  return (
    <>
      {/* ── topo ── */}
      <section className="nh-fd-hero" aria-labelledby="nh-fd-title">
        <div className="nh-fd-hero-bg" aria-hidden="true">
          <img src={foodCover("Pizzaria")} alt="" width="640" height="480" />
        </div>
        <div className="nh-container nh-fd-hero-inner">
          <div className="nh-fd-hero-copy">
            <p className="nh-fd-hero-kicker">Praça de alimentação<span className="nh-fd-kicker-place"> · {COMMUNITY_NAME}</span></p>
            <h1 id="nh-fd-title">Sabores <span className="nh-fd-title-accent">daqui</span></h1>
            <p className="nh-fd-hero-lead">
              A gastronomia do {COMMUNITY_NAME}: tradição, comida boa e gente da nossa comunidade. Escolha o lugar, monte o pedido e envie pelo WhatsApp.
            </p>

            <form id="nh-fd-search" className="nh-fd-search" role="search" onSubmit={(e) => e.preventDefault()}>
              <label htmlFor={searchId} className="nh-sr-only">Buscar comida ou lugar</label>
              <SearchIcon />
              <input
                id={searchId}
                type="search"
                inputMode="search"
                autoComplete="off"
                placeholder="O que você quer comer hoje?"
                value={q}
                onChange={(e) => set({ q: e.target.value || null })}
              />
              {q ? (
                <button type="button" className="nh-fd-clear" onClick={() => set({ q: null })} aria-label="Limpar busca"><Line d={I.close} size={18} /></button>
              ) : null}
            </form>

            <div className="nh-fd-hero-row">
              {origin ? (
                <button type="button" className="nh-fd-locate is-on" onClick={stopLocation}>
                  <Line d={I.locate} size={18} /> Usando sua localização <Line d={I.close} size={14} />
                </button>
              ) : (
                <button type="button" className="nh-fd-locate" onClick={locateNow} disabled={geo.status === "asking"}>
                  <Line d={I.locate} size={18} /> {geo.status === "asking" ? "Localizando…" : "Perto de mim"}
                </button>
              )}
              <Link to={LAUNCH_URLS.map} className="nh-fd-locate nh-fd-maplink">
                <Line d={I.pin} size={18} /> Ver no mapa
              </Link>
              <ul className="nh-fd-hero-stats" aria-label="Resumo">
                <li><strong>{FOOD_PLACES.length}</strong> lugares</li>
                <li><Line d={I.whats} size={18} /><strong>{WHATS_COUNT}</strong> com WhatsApp</li>
                {MENU_COUNT > 0 ? <li><strong>{MENU_COUNT}</strong> com cardápio online</li> : null}
              </ul>
            </div>
            <p className="nh-fd-geo-msg" role="status" aria-live="polite">
              {geo.status === "denied"
                ? "Localização bloqueada. Para ver distâncias, permita o acesso nas configurações do navegador."
                : geo.status === "unavailable"
                  ? "Este navegador não informa a localização."
                  : geo.status === "error"
                    ? "Não foi possível obter sua localização agora. Tente de novo."
                    : origin && nearestDist !== null && nearestDist > 5000
                      ? `Você está a cerca de ${formatDistance(nearestDist)} do Complexo. As distâncias são aproximadas.`
                      : origin
                        ? "Distâncias aproximadas, medidas até o centro do bairro de cada lugar."
                        : null}
            </p>
          </div>

          <div className="nh-fd-cats" role="group" aria-label="Categorias">
            {CATEGORY_ITEMS.map((item) => (
              <button
                key={item.key}
                type="button"
                className="nh-fd-cat"
                aria-pressed={item.category === null ? !kind : kind === item.category}
                onClick={() => set({ tipo: item.category === null || kind === item.category ? null : item.category })}
              >
                <span className="nh-fd-cat-icon">
                  {item.category === null ? <Line d={I.grid} size={24} /> : <KindIcon category={item.category} size={24} />}
                </span>
                <span className="nh-fd-cat-copy">
                  <span className="nh-fd-cat-label">{item.label}</span>
                  <span className="nh-fd-cat-count">{item.count}<span className="nh-sr-only"> {item.count === 1 ? "lugar" : "lugares"}</span></span>
                </span>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* ── como funciona ── */}
      <section className="nh-fd-how" aria-label="Como pedir">
        <ol className="nh-container nh-fd-steps">
          {STEPS.map((s, i) => (
            <li key={s.title}>
              <span className="nh-fd-step-icon" aria-hidden="true"><Line d={s.icon} size={22} /></span>
              <span>
                <strong>{i + 1}. {s.title}</strong>
                <small>{s.text}</small>
              </span>
            </li>
          ))}
        </ol>
      </section>

      {/* ── conteúdo ── */}
      <section id="gastronomia" className="nh-fd" aria-label="Lugares para comer">
        <div className="nh-container nh-fd-layout">
          <aside className="nh-fd-side" aria-label="Filtros">
            <FilterGroups {...filterProps} />
          </aside>

          <div className="nh-fd-main">
            {MENU_COUNT === 0 && !hasFilters ? (
              <aside className="nh-fd-soon" aria-label="Aviso sobre cardápios">
                <span className="nh-fd-soon-icon" aria-hidden="true"><Line d={I.book} size={22} /></span>
                <p>
                  <strong>Nenhum cardápio online publicado ainda.</strong> Quando um estabelecimento publicar o seu, ele aparece aqui com pedido pronto para o WhatsApp.
                  Por enquanto, chame o lugar e peça direto.
                </p>
              </aside>
            ) : null}

            {savedPlaces.length > 0 && !hasFilters ? (
              <div className="nh-fd-block">
                <div className="nh-fd-block-head">
                  <h2 className="nh-fd-h2">Seus salvos</h2>
                  <button type="button" className="nh-fd-link" onClick={() => set({ salvos: "1" })}>
                    Ver só os salvos <ArrowIcon />
                  </button>
                </div>
                <ul className="nh-fd-rail">
                  {savedPlaces.map((p) => (
                    <li key={p.id}>
                      <Link to={placePath(p)} className="nh-fd-mini">
                        <span className="nh-fd-mini-icon" aria-hidden="true"><KindIcon category={p.category} size={20} /></span>
                        <span className="nh-fd-mini-text">
                          <strong>{p.name}</strong>
                          <small>{foodKind(p.category).short} · {p.hoodLabel}</small>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {withMenu.length > 0 && !hasFilters ? (
              <div className="nh-fd-block">
                <div className="nh-fd-block-head">
                  <h2 className="nh-fd-h2">Peça agora</h2>
                  <button type="button" className="nh-fd-link" onClick={() => set({ cardapio: "1" })}>
                    Só com cardápio online <ArrowIcon />
                  </button>
                </div>
                <ul className={`nh-fd-grid${view === "list" ? " is-list" : ""}`}>
                  {withMenu.map((p) => <StoreCard key={p.id} place={p} origin={origin} />)}
                </ul>
              </div>
            ) : null}

            <div className="nh-fd-toolbar">
              <p className="nh-fd-count" aria-live="polite">
                <strong>{results.length}</strong> {results.length === 1 ? "lugar" : "lugares"}
                {hasFilters ? " encontrados" : ""}
              </p>
              {hasFilters ? (
                <button type="button" className="nh-fd-link nh-fd-clear-all" onClick={clearFilters}>Limpar filtros</button>
              ) : null}
              <div className="nh-fd-tools">
                {/* filtros em gaveta: só abaixo de 1024 px; acima, a coluna lateral mostra os mesmos filtros */}
                <button
                  type="button"
                  className={`nh-fd-filter-btn${activeFilterCount > 0 ? " is-active" : ""}`}
                  onClick={() => setDrawerOpen(true)}
                  aria-haspopup="dialog"
                  aria-label={`Filtros${activeFilterCount > 0 ? `, ${activeFilterCount} ${activeFilterCount > 1 ? "ativos" : "ativo"}` : ""}`}
                >
                  <Line d={I.filter} size={16} />
                  Filtros
                  {activeFilterCount > 0 ? <span className="nh-fd-filter-count" aria-hidden="true">{activeFilterCount}</span> : null}
                </button>
                <label className="nh-fd-sort">
                  <span className="nh-sr-only">Ordenar lugares</span>
                  <select value={sort} onChange={(e) => set({ ordem: e.target.value === "az" ? null : e.target.value })}>
                    <option value="az">Nome (A–Z)</option>
                    <option value="bairro">Bairro</option>
                    {origin ? <option value="perto">Mais perto</option> : null}
                  </select>
                </label>
                <div className="nh-fd-view" role="group" aria-label="Visualização dos lugares">
                  <button type="button" aria-label="Em grade" aria-pressed={view === "grid"} onClick={() => setView("grid")}><Line d={I.grid} size={18} /></button>
                  <button type="button" aria-label="Em lista" aria-pressed={view === "list"} onClick={() => setView("list")}><Line d={I.list} size={18} /></button>
                </div>
              </div>
            </div>

            {results.length === 0 ? (
              <div className="nh-fd-empty">
                <p className="nh-fd-empty-title">{onlySaved && saved.length === 0 ? "Você ainda não salvou nenhum lugar" : "Nenhum lugar com esses filtros"}</p>
                <p>{onlySaved && saved.length === 0 ? "Toque no coração de um lugar para guardar aqui. Fica só neste aparelho." : "Tente outra palavra, outro bairro ou limpe os filtros."}</p>
                <Link to="/contato" className="nh-fd-link">Conhece um lugar daqui? Indique para a gente <ArrowIcon /></Link>
              </div>
            ) : hasFilters || sort === "perto" ? (
              <div className="nh-fd-block">
                {sort === "perto" ? <h2 className="nh-fd-h2">Mais perto de você</h2> : null}
                <ul className={`nh-fd-grid${view === "list" ? " is-list" : ""}`}>
                  {results.map((p) => <StoreCard key={p.id} place={p} origin={origin} />)}
                </ul>
              </div>
            ) : (
              byHood.map((g) => (
                <div key={g.hood} className="nh-fd-block">
                  <div className="nh-fd-block-head">
                    <h2 className="nh-fd-h2">{HOOD_LABELS[g.hood]}</h2>
                    <button
                      type="button"
                      className="nh-fd-link"
                      onClick={() => set({ bairro: g.hood })}
                      aria-label={`Ver só ${HOOD_LABELS[g.hood]}: ${g.places.length} ${g.places.length === 1 ? "lugar" : "lugares"}`}
                    >
                      {g.places.length} {g.places.length === 1 ? "lugar" : "lugares"} <ArrowIcon />
                    </button>
                  </div>
                  <ul className={`nh-fd-grid${view === "list" ? " is-list" : ""}`}>
                    {g.places.map((p) => <StoreCard key={p.id} place={p} origin={origin} showHood={false} />)}
                  </ul>
                </div>
              ))
            )}

            <aside className="nh-fd-owner" aria-label="Para estabelecimentos">
              <div>
                <p className="nh-fd-owner-kicker">Para quem cozinha no bairro</p>
                <h2>Seu lugar aqui, com cardápio e pedido pelo WhatsApp.</h2>
                <p>Página própria, cardápio digital e pedidos organizados que chegam prontos na sua conversa.</p>
              </div>
              <Link to="/contato" className="nh-fd-btn nh-fd-btn--primary nh-fd-owner-cta">
                Quero cadastrar meu lugar <ArrowIcon />
              </Link>
            </aside>

            <p className="nh-data-note">
              {FOOD_PLACES.length} lugares com dados verificados · atualizado em {formatDateBR(TERRITORY_DATA_EXPORTED_AT)}.
              WhatsApp aparece para números de celular. Horários e cardápio: confirme com o estabelecimento.
            </p>
          </div>
        </div>
      </section>

      <FilterDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        onClear={() => set({ tipo: null, bairro: null, whats: null, insta: null, aberto: null, cardapio: null, salvos: null })}
        resultCount={results.length}
        filters={filterProps}
      />
    </>
  );
}

/* ── filtros (sidebar no desktop e gaveta no celular usam o mesmo bloco) ── */
type FilterGroupsProps = {
  kind: string;
  hood: string;
  onlyWhats: boolean;
  onlyInsta: boolean;
  onlyOpen: boolean;
  onlyMenu: boolean;
  onlySaved: boolean;
  savedCount: number;
  set: (patch: Record<string, string | null>) => void;
};

function FilterGroups({ kind, hood, onlyWhats, onlyInsta, onlyOpen, onlyMenu, onlySaved, savedCount, set }: FilterGroupsProps) {
  const uid = useId();
  return (
    <>
      <div className="nh-fd-group">
        <p className="nh-fd-group-title" id={`${uid}-cat`}>Categoria</p>
        <div className="nh-fd-options" role="group" aria-labelledby={`${uid}-cat`}>
          <button type="button" className="nh-fd-opt" aria-pressed={!kind} onClick={() => set({ tipo: null })}>
            <span className="nh-fd-opt-icon"><Line d={I.grid} size={18} /></span>
            <span className="nh-fd-opt-label">Todas</span>
            <span className="nh-fd-opt-count">{FOOD_PLACES.length}</span>
          </button>
          {FOOD_CATEGORIES.map(({ category, count }) => (
            <button key={category} type="button" className="nh-fd-opt" aria-pressed={kind === category} onClick={() => set({ tipo: kind === category ? null : category })}>
              <span className="nh-fd-opt-icon"><KindIcon category={category} size={18} /></span>
              <span className="nh-fd-opt-label">{foodKind(category).short}</span>
              <span className="nh-fd-opt-count">{count}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="nh-fd-group">
        <p className="nh-fd-group-title" id={`${uid}-hood`}>Bairro</p>
        <div className="nh-fd-options nh-fd-options--pills" role="group" aria-labelledby={`${uid}-hood`}>
          <button type="button" className="nh-fd-opt" aria-pressed={!hood} onClick={() => set({ bairro: null })}>
            <span className="nh-fd-opt-label">Todos</span>
          </button>
          {FOOD_HOODS.map((h) => (
            <button key={h} type="button" className="nh-fd-opt" aria-pressed={hood === h} onClick={() => set({ bairro: hood === h ? null : h })}>
              <span className="nh-fd-opt-label">{HOOD_LABELS[h]}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="nh-fd-group">
        <p className="nh-fd-group-title" id={`${uid}-pref`}>Preferências</p>
        <div className="nh-fd-options nh-fd-options--pills" role="group" aria-labelledby={`${uid}-pref`}>
          <button type="button" className="nh-fd-opt" aria-pressed={onlySaved} onClick={() => set({ salvos: onlySaved ? null : "1" })}>
            <span className="nh-fd-opt-icon"><Line d={I.heart} size={16} /></span>
            <span className="nh-fd-opt-label">Salvos{savedCount ? ` (${savedCount})` : ""}</span>
          </button>
          <button type="button" className="nh-fd-opt" aria-pressed={onlyMenu} disabled={MENU_COUNT === 0} onClick={() => set({ cardapio: onlyMenu ? null : "1" })}>
            <span className="nh-fd-opt-icon"><Line d={I.book} size={16} /></span>
            <span className="nh-fd-opt-label">Cardápio online{MENU_COUNT === 0 ? " · nenhum ainda" : ""}</span>
          </button>
          <button type="button" className="nh-fd-opt" aria-pressed={onlyWhats} onClick={() => set({ whats: onlyWhats ? null : "1" })}>
            <span className="nh-fd-opt-icon"><Line d={I.whats} size={16} /></span>
            <span className="nh-fd-opt-label">Pede no WhatsApp</span>
          </button>
          <button type="button" className="nh-fd-opt" aria-pressed={onlyInsta} onClick={() => set({ insta: onlyInsta ? null : "1" })}>
            <span className="nh-fd-opt-icon"><Line d={I.insta} size={16} /></span>
            <span className="nh-fd-opt-label">Tem Instagram</span>
          </button>
          <button type="button" className="nh-fd-opt" aria-pressed={onlyOpen} disabled={!HAS_HOURS} onClick={() => set({ aberto: onlyOpen ? null : "1" })}>
            <span className="nh-fd-opt-icon"><Line d={I.clock} size={16} /></span>
            <span className="nh-fd-opt-label">Aberto agora{HAS_HOURS ? "" : " · sem horários ainda"}</span>
          </button>
        </div>
      </div>
    </>
  );
}

/** Gaveta de filtros no celular: <dialog> nativo (foco preso, Esc fecha, foco volta ao botão). */
function FilterDrawer({ open, onClose, onClear, resultCount, filters }: {
  open: boolean;
  onClose: () => void;
  onClear: () => void;
  resultCount: number;
  filters: FilterGroupsProps;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      if (typeof dialog.showModal === "function") dialog.showModal();
      else dialog.setAttribute("open", "");
    }
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      className="nh-fd-drawer"
      aria-labelledby="nh-fd-drawer-title"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      <div className="nh-fd-drawer-panel">
        <div className="nh-fd-drawer-head">
          <h2 id="nh-fd-drawer-title">Filtros</h2>
          <button type="button" className="nh-fd-close" onClick={onClose} aria-label="Fechar filtros">
            <Line d={I.close} size={20} />
          </button>
        </div>
        <div className="nh-fd-drawer-body">
          <FilterGroups {...filters} />
        </div>
        <div className="nh-fd-drawer-footer">
          <button type="button" className="nh-fd-drawer-clear" onClick={onClear}>
            Limpar
          </button>
          <button type="button" className="nh-fd-drawer-apply" onClick={onClose}>
            Ver {resultCount} {resultCount === 1 ? "lugar" : "lugares"}
          </button>
        </div>
      </div>
    </dialog>
  );
}
