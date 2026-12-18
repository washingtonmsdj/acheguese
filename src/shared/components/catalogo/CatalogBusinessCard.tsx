import React, { useState } from "react";

import { Copy } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { BusinessLogo } from "@/shared/components/ui/business-logo";
import { cn } from "@/shared/utils/cn";
import { getBusinessCategoryLabel } from "@/shared/taxonomy/businessCategories";
interface Biz {
  name: string;
  category: string;
  logo: string | null;
  capa: string | null;
  neighborhood: string | null;
  description: string | null;
}

export default function CatalogBusinessCard({ biz }: { biz: Biz }) {
  // Capa morta (arquivo removido, 404, rede) não pode ficar como imagem
  // quebrada do navegador: cai para o mesmo cabeçalho de "sem capa".
  // A falha é chaveada pela URL — trocar a capa limpa a falha sozinho e
  // voltar à URL morta não retenta.
  const [failedCover, setFailedCover] = useState<string | null>(null);
  const cover = biz.capa && biz.capa !== failedCover ? biz.capa : null;
  return (
    <div className="relative overflow-hidden rounded-2xl border bg-card">
      {cover ? (
        <div className="relative h-40">
          <img
            src={cover}
            alt={`Capa de ${biz.name}`}
            className="h-full w-full object-cover"
            loading="lazy"
            onError={() => setFailedCover(cover)}
          />
          <div className="absolute inset-0 bg-gradient-to-t from-background/90 via-background/30 to-transparent" />
        </div>
      ) : (
        <div className="h-28 bg-secondary" />
      )}

      <div className={cn("p-4", cover ? "-mt-10" : "")}>
        <div className="flex items-start gap-3">
          <div className="h-14 w-14 rounded-2xl bg-card border overflow-hidden shrink-0">
            <BusinessLogo
              name={biz.name}
              logoUrl={biz.logo}
              alt={`Logo de ${biz.name}`}
              initialsClassName="text-2xl"
            />
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="text-lg font-bold font-display break-words">
              {biz.name}
            </h1>
            <p className="text-sm text-muted-foreground break-words">
              {biz.category.trim()
                ? getBusinessCategoryLabel(biz.category)
                : "Categoria não informada"}
              {biz.neighborhood ? ` • ${biz.neighborhood}` : ""}
            </p>
            {biz.description && (
              <p className="mt-1 text-xs text-muted-foreground break-words whitespace-pre-line">
                {biz.description}
              </p>
            )}
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Badge className="bg-primary/10 text-primary border-primary/20">
            URL compartilhável
          </Badge>
          <Button
            variant="outline"
            size="sm"
            className="h-8"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(window.location.href);
                toast.success("Link copiado!");
              } catch {
                toast.error("Não foi possível copiar o link.");
              }
            }}
          >
            <Copy className="h-3.5 w-3.5" />
            Copiar link
          </Button>
        </div>
      </div>
    </div>
  );
}
