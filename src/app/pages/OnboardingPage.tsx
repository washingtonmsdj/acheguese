import React, { useMemo, useState } from "react";
import { Helmet } from "react-helmet-async";
import { ArrowLeft, ChevronRight, RotateCcw, Search } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useOnboarding } from "@/app/features/onboarding/hooks/useOnboarding";

const INITIAL_VISIBLE = 5;

function normalize(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function titleCase(value: string): string {
  return value
    .toLowerCase()
    .split(/\s+/)
    .map((word) => (word.length > 2 ? word.charAt(0).toUpperCase() + word.slice(1) : word))
    .join(" ");
}

export default function OnboardingPage() {
  const navigate = useNavigate();
  const {
    neighborhoods,
    cityName,
    stateName,
    onNeighborhoodSelect,
    onConfirm,
    isLoading,
  } = useOnboarding();

  const [query, setQuery] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [showSearch, setShowSearch] = useState(false);

  const filtered = useMemo(() => {
    const q = normalize(query.trim());
    if (!q) return neighborhoods;
    return neighborhoods.filter((n) => normalize(n).includes(q));
  }, [neighborhoods, query]);

  const hasQuery = query.trim().length > 0;
  const visible = showAll || hasQuery ? filtered : filtered.slice(0, INITIAL_VISIBLE);
  const canShowMore = !showAll && !hasQuery && filtered.length > INITIAL_VISIBLE;

  const handleSelect = (neighborhood: string) => {
    onNeighborhoodSelect(neighborhood);
    // confirm immediately, matching the concept (tap-to-enter)
    setTimeout(() => onConfirm(), 0);
  };

  return (
    <div className="flex h-[100dvh] flex-col overflow-hidden bg-territory-canvas text-territory-ink">
      {/* Onda SEO 14: /onboarding é fluxo de entrada (escolha de bairro
          pós-cadastro), não landing — sem Helmet ele herdava a identidade
          da raiz e era indexável. Mesmo noindex do restante do fluxo auth. */}
      <Helmet>
        <title>Escolha seu bairro | Achegue-se</title>
        <meta name="robots" content="noindex, nofollow" />
      </Helmet>
      {/* Header */}
      <header
        className="shrink-0 bg-territory-canvas"
        style={{ paddingTop: "env(safe-area-inset-top)" }}
      >
        <div className="flex items-center justify-between px-4 pb-3 pt-5">
          <button
            onClick={() => navigate(-1)}
            className="-ml-1 flex min-h-11 items-center gap-1 rounded-full px-1.5 py-1 text-territory-brand transition-colors hover:bg-territory-brand/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-territory-brand/40"
            aria-label="Voltar"
          >
            <ArrowLeft className="h-5 w-5" />
            <span className="text-[17px] font-semibold leading-none">
              {titleCase(cityName)}, {stateName.toUpperCase()}
            </span>
          </button>

          <button
            onClick={() => setShowSearch((v) => !v)}
            aria-label={showSearch ? "Fechar busca" : "Buscar bairro"}
            className="flex h-11 w-11 items-center justify-center rounded-full text-territory-muted transition-colors hover:bg-territory-raised hover:text-territory-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-territory-brand/40"
          >
            {showSearch ? <RotateCcw className="h-5 w-5" /> : <Search className="h-5 w-5" />}
          </button>
        </div>

        {showSearch ? (
          <div className="px-4 pb-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-territory-muted" />
              <input
                autoFocus
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Buscar bairro"
                aria-label="Buscar bairro"
                className="h-11 min-h-11 w-full rounded-full border border-territory-border bg-territory-raised/50 pl-10 pr-4 text-sm text-territory-ink placeholder:text-territory-muted focus:border-territory-brand focus:bg-territory-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-territory-brand/30"
              />
            </div>
          </div>
        ) : null}
      </header>

      {/* Content */}
      <main className="flex min-h-0 flex-1 flex-col px-4">
        <h1 className="shrink-0 pt-1 font-display text-[26px] font-semibold leading-[1.18] text-territory-ink">
          Escolha um bairro para
          <br />
          ver o que acontece por lá.
        </h1>

        <div className="mt-5 min-h-0 flex-1 overflow-hidden">
          {isLoading && neighborhoods.length === 0 ? (
            <div className="space-y-1">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="h-[68px] animate-pulse rounded-xl bg-territory-raised/50" />
              ))}
            </div>
          ) : visible.length === 0 ? (
            <p className="mt-4 text-[15px] text-territory-muted">
              {hasQuery
                ? `Nenhum bairro encontrado para "${query}".`
                : "Nenhum bairro ativo. Você pode continuar pela visão municipal."}
            </p>
          ) : (
            <ul
              data-testid="neighborhood-list"
              className="h-full overflow-y-auto pr-1"
            >
              {visible.map((neighborhood) => (
                <li key={neighborhood} className="border-b border-territory-border/70 last:border-b-0">
                  <button
                    data-testid={`neighborhood-option-${normalize(neighborhood).replace(/\s+/g, "-")}`}
                    onClick={() => handleSelect(neighborhood)}
                    className="group flex min-h-[68px] w-full items-center justify-between gap-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-territory-brand/30"
                  >
                    <span className="text-[18px] font-medium leading-tight text-territory-ink group-hover:text-territory-brand">
                      {neighborhood}
                    </span>
                    <ChevronRight className="h-5 w-5 text-territory-muted/70 transition-transform group-hover:translate-x-0.5 group-hover:text-territory-brand" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <footer
          className="flex shrink-0 flex-col items-center gap-1 pt-2"
          style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 96px)" }}
        >
          {canShowMore ? (
            <button
              onClick={() => setShowAll(true)}
              className="min-h-11 rounded-full px-5 text-[16px] font-semibold text-territory-brand transition-colors hover:bg-territory-brand/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-territory-brand/40"
            >
              Ver todos os bairros
            </button>
          ) : null}

          {(showAll || hasQuery) && neighborhoods.length > 0 ? (
            <button
              onClick={onConfirm}
              className="text-[13px] text-territory-muted underline-offset-4 transition-colors hover:text-territory-ink hover:underline"
            >
              Continuar sem escolher bairro
            </button>
          ) : null}
        </footer>
      </main>
    </div>
  );
}
