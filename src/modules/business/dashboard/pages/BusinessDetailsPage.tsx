import type { ReactNode } from "react";
import { Link } from "react-router-dom";

import { businessManagementRoutes } from "@/core/business/utils/businessManagementRoutes";
import { useActiveBusinessDashboardContext } from "@/modules/business/dashboard/businessDashboardContext";
import { getBusinessCategoryLabel } from "@/shared/taxonomy/businessCategories";
import { getBusinessStatusPresentation } from "../presentation/businessStatusPresentation";

export default function BusinessDetailsPage() {
  const { businessId, business, publicUrl } = useActiveBusinessDashboardContext();

  return (
    <div>
      <header className="biz-page-head">
        <div>
          <h1 className="business-management-title">Dados da empresa</h1>
          <p className="biz-lead">Tudo o que está cadastrado, em um lugar só.</p>
        </div>
        <Link className="biz-button" data-quiet to={businessManagementRoutes.edit(businessId)}>Editar dados</Link>
      </header>

      <div className="grid gap-x-12 lg:grid-cols-2">
        <Section title="Identidade">
          <Field label="Nome" value={business.name} />
          <Field label="Categoria" value={getBusinessCategoryLabel(business.category)} />
          <Field label="Situação" value={getBusinessStatusPresentation(business.status).label} />
          <Field label="Página pública" value={publicUrl || "Ainda não disponível"} />
          <Field label="Identificador" value={businessId} />
        </Section>
        <div>
          <Section title="Contato">
            <Field label="WhatsApp" value={business.whatsapp || "Não informado"} />
            <Field label="Telefone" value={business.phone || "Não informado"} />
            <Field label="E-mail" value={business.email || "Não informado"} />
            <Field label="Site" value={business.website || "Não informado"} />
          </Section>
          <Section title="Localização">
            <Field label="Endereço" value={business.business_address || "Não informado"} />
            <Field
              label="Cidade"
              value={[business.business_city, business.business_state].filter(Boolean).join(", ") || "Não informado"}
            />
          </Section>
        </div>
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mb-8">
      <h2 className="biz-heading">{title}</h2>
      <dl className="business-management-fields">{children}</dl>
    </section>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}
