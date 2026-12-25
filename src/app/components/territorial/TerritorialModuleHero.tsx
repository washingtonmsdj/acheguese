import { ArrowLeft } from "lucide-react";
import { Link } from "react-router-dom";
import { TerritoryModuleNav, type TerritoryModuleNavItem } from "./TerritoryModuleNav";
import "./TerritorialModuleHero.css";

export interface TerritorialModuleHeroProps {
  territory: string;
  /** Território maior, mostrado na visão geral quando é outro. */
  scopeLabel?: string;
  module: string;
  title: string;
  description: string;
  /** Só a visão geral mostra foto. */
  backgroundImage?: string;
  backgroundImageSrcSet?: string;
  navItems: readonly TerritoryModuleNavItem[];
}

export function TerritorialModuleHero({
  territory,
  scopeLabel,
  module,
  title,
  description,
  backgroundImage,
  backgroundImageSrcSet,
  navItems,
}: TerritorialModuleHeroProps) {
  const isHome = module === "home";
  const homeHref = navItems.find((item) => item.id === "home")?.href;
  const parentLabel = scopeLabel && scopeLabel !== territory ? scopeLabel : null;

  return (
    <section
      className={`tmh tmh--${module}`}
      data-module={module}
      aria-labelledby="territorial-module-hero-title"
    >
      <div className="tmh__inner">
        <div className="tmh__top">
          <div>
            {!isHome && homeHref ? (
              <nav className="tmh__breadcrumbs" aria-label="Navegação estrutural">
                <Link className="tmh__back" to={homeHref} aria-label={`Voltar para ${territory}`}>
                  <ArrowLeft aria-hidden="true" /> {territory}
                </Link>
              </nav>
            ) : parentLabel ? (
              <p className="tmh__breadcrumbs"><span>{parentLabel}</span></p>
            ) : null}
            <h1 id="territorial-module-hero-title">{title}</h1>
            <p className="tmh__description">{description}</p>
          </div>
          {/*
            A foto e decorativa, nao conteudo proprio: o territorio sem hero
            usa a imagem generica e alguns heroes do manifesto compartilham a
            mesma foto entre slugs. Um alt derivado do nome do territorio
            afirmaria algo de um lugar que a imagem pode nao mostrar. O nome
            acessivel da secao vem do h1 (aria-labelledby acima).
          */}
          {isHome ? (
            <img
              className="tmh__image"
              src={backgroundImage}
              srcSet={backgroundImageSrcSet}
              sizes="(min-width: 761px) 40rem, 100vw"
              fetchpriority="high"
              alt=""
              aria-hidden="true"
              width="1536"
              height="1024"
            />
          ) : null}
        </div>
        <TerritoryModuleNav items={navItems} activeModule={module} />
      </div>
    </section>
  );
}

export { TerritoryModuleNav } from "./TerritoryModuleNav";
export type { TerritoryModuleNavItem } from "./TerritoryModuleNav";
