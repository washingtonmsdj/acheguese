import { Navigation, Store } from "lucide-react";
import { useNavigate } from "react-router-dom";

import type { NearbyBusiness } from "@/core/nearby/domain/types";
import { formatNearbyDistance } from "@/core/nearby/utils/nearbyDistance";
import { NEARBY_QUICK_ROUTES_LIMIT } from "@/core/nearby/config/nearbyConfig";

interface NearbyQuickRoutesProps {
  businesses: readonly NearbyBusiness[];
}

export function NearbyQuickRoutes({ businesses }: NearbyQuickRoutesProps) {
  const navigate = useNavigate();
  const visibleBusinesses = businesses.slice(0, NEARBY_QUICK_ROUTES_LIMIT);
  // Corte sinalizado em relação à lista recebida, sem inventar total geral.
  const truncated = visibleBusinesses.length < businesses.length;

  return (
    <section className="nb-routes">
      <header className="nb-section-heading">
        <div>
          <Navigation />
          <span>
            <h2>Rotas rápidas</h2>
            <p>
              {truncated
                ? `Atalhos para os primeiros ${visibleBusinesses.length} de ${businesses.length} resultados exibidos.`
                : "Atalhos para os primeiros resultados."}
            </p>
          </span>
        </div>
      </header>
      <div>
        {visibleBusinesses.map((business) => (
          <button
            type="button"
            key={business.id}
            onClick={() => navigate(business.canonicalUrl)}
          >
            <span>
              {business.logo ? <img src={business.logo} alt="" /> : <Store />}
            </span>
            <strong>{business.name}</strong>
            <small>{formatNearbyDistance(business.distanceMeters)}</small>
          </button>
        ))}
      </div>
    </section>
  );
}
