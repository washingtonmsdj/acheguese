import { SEO } from "@/shared/components/seo/SEO";
import { Activity, AlertCircle } from "lucide-react";
import { Link } from "react-router-dom";

import { Badge } from "@/shared/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { PLATFORM_BRAND } from "@/shared/config/brand";

export default function StatusPage() {
  return (
    <>
      <SEO title="Status da plataforma" description="Informações públicas de disponibilidade do Achegue-se." url="/status" />

      <div className="min-h-screen bg-territory-canvas px-4 py-10 sm:px-6">
        <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-3xl space-y-6">
          <header className="space-y-3 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-territory-brand/10 text-territory-brand">
              <Activity className="h-6 w-6" aria-hidden="true" />
            </div>
            <h1 className="text-3xl font-bold tracking-tight text-territory-ink sm:text-4xl">
              Status da plataforma
            </h1>
            <p className="text-sm leading-6 text-territory-muted sm:text-base">
              Informações públicas de disponibilidade do {PLATFORM_BRAND.name}.
            </p>
          </header>

          <Card className="border-territory-border bg-territory-surface text-territory-ink shadow-sm">
            <CardHeader className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <CardTitle className="flex items-center gap-2">
                  <AlertCircle className="h-5 w-5 text-territory-muted" aria-hidden="true" />
                  Monitoramento público
                </CardTitle>
                <Badge variant="outline" className="border-territory-border bg-territory-raised text-territory-muted">Não publicado</Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-sm leading-6 text-territory-muted">
                O Achegue-se ainda não possui uma fonte pública dedicada para
                publicar disponibilidade, uptime ou latência em tempo real. Para
                evitar informações imprecisas, esta página não infere o estado
                da plataforma a partir de verificações internas.
              </p>
              <p className="text-sm leading-6 text-territory-muted">
                Se você estiver com dificuldade para usar algum recurso, tente
                novamente e utilize o canal oficial de contato para relatar o
                problema.
              </p>
              <Link
                to="/contato"
                className="inline-flex text-sm font-medium text-territory-brand underline-offset-4 hover:underline"
              >
                Ir para contato
              </Link>
            </CardContent>
          </Card>
        </main>
      </div>
    </>
  );
}
