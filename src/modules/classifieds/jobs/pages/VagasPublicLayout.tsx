/**
 * VagasPublicLayout - Layout principal da página de vagas.
 *
 * SSOT: layout reutilizável com projeção visual territorial e props tipadas.
 */

import type { ReactNode } from "react";
import { SEO } from "@/shared/components/seo/SEO";
import { moduleSeoRobots } from "@/core/routing/seo/territorialSeoPolicy";
import { buildPublicAbsoluteUrl } from "@/shared/config/publicAppOrigin";
import { generateBreadcrumbSchema } from "@/shared/utils/seo/jsonLd";

export interface VagasPublicLayoutProps {
  readonly pageTitle: string;
  readonly pageDescription: string;
  /** Canonical path da lista territorial (ex.: /ba/salvador/vagas). */
  readonly pageUrl?: string;
  readonly emitSeo?: boolean;
  readonly children: ReactNode;
}

export function VagasPublicLayout({
  pageTitle,
  pageDescription,
  pageUrl,
  emitSeo = true,
  children,
}: VagasPublicLayoutProps) {
  // Onda SEO 17: a lista nao tinha gate de robots — o detalhe ganhou na
  // onda 11, a lista nao. Jobs pausado agora e noindex aqui tambem, e o
  // BreadcrumbList da lista so sai com o modulo indexavel.
  const jobsRobots = moduleSeoRobots("jobs");
  const breadcrumbSchema =
    jobsRobots.startsWith("index") && pageUrl
      ? generateBreadcrumbSchema([
          { name: "Início", url: buildPublicAbsoluteUrl("/") },
          { name: "Vagas", url: buildPublicAbsoluteUrl(pageUrl) },
        ])
      : undefined;
  return (
    <div className="flex min-h-screen w-full flex-col bg-territory-canvas text-territory-ink">
      {emitSeo ? (
        <SEO
          title={pageTitle}
          description={pageDescription}
          url={pageUrl}
          robots={jobsRobots}
          structuredData={breadcrumbSchema}
        />
      ) : null}
      {children}
    </div>
  );
}
