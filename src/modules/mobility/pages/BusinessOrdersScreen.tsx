/**
 * BusinessOrdersScreen - Rota "pedidos" da area da empresa (Central).
 *
 * Integracao da onda entregas-5: monta o BusinessOrdersPanel (onda 4)
 * na rota /central/empresas/:businessId/pedidos, dentro do
 * BusinessDashboardShellPage, alimentado por useBusinessOrders com o
 * id de origem dos pedidos da empresa (business_data_id, mesma
 * convencao SSOT das entregas de gastronomia; fallback business.id,
 * mesmo padrao do BusinessAdsPage).
 *
 * A rota so entra no grafo da Central quando o modulo mobility esta
 * ativo no lifecycleRegistry (gate em CentralRoutes): enquanto
 * pausado, a rota nao existe e o catch-all responde NotFound.
 */

import { Helmet } from "react-helmet-async";
import { useOutletContext } from "react-router-dom";

import { BusinessOrdersPanel } from "../components/BusinessOrdersPanel";
import { useBusinessOrders } from "../hooks/useBusinessOrders";

interface BusinessOrdersOutletContext {
  business: {
    id: string;
    business_data_id?: string | null;
    name?: string | null;
  };
}

export default function BusinessOrdersScreen() {
  const { business } = useOutletContext<BusinessOrdersOutletContext>();
  // `??` nao cai para o fallback com ""/"   ": id em branco nao e
  // identidade, entao vale o primeiro id nao-vazio (trim) dos dois.
  const ordersSourceId =
    business.business_data_id?.trim() || business.id?.trim() || "";
  const { orders, isTruncated, isLoading, isError } =
    useBusinessOrders(ordersSourceId);

  return (
    <>
      <Helmet>
        <title>Pedidos | {business.name ?? "Empresa"}</title>
      </Helmet>

      <div className="space-y-3">
        <div>
          <h1 className="text-xl font-semibold">Pedidos da empresa</h1>
          <p className="text-sm text-muted-foreground">
            Acompanhe os pedidos da empresa e a entrega de cada um.
          </p>
        </div>

        <BusinessOrdersPanel
          orders={orders}
          isTruncated={isTruncated}
          isLoading={isLoading}
          isError={isError}
        />
      </div>
    </>
  );
}
