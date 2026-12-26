/**
 * IdentityUrlPreview
 * Exibe preview da URL pública do identificador.
 */

import { Globe } from 'lucide-react';

interface IdentityUrlPreviewProps {
  url: string;
  label?: string;
}

/** Troca as partes ainda não escolhidas (":uf/:cidade/:territorio") por reticências. */
const readableUrl = (url: string) =>
  url
    .replace(/^https?:\/\//, "")
    .split("/")
    .map((part) => (part.startsWith(":") ? "…" : part))
    .filter((part, index, parts) => part !== "…" || parts[index - 1] !== "…")
    .join("/");

export function IdentityUrlPreview({ url, label = 'URL pública' }: IdentityUrlPreviewProps) {
  if (!url) return null;

  return (
    <div className="flex min-w-0 items-start gap-1.5 text-sm text-muted-foreground">
      <Globe className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <span className="sr-only">{label}:</span>
      <span className="min-w-0 break-all">{readableUrl(url)}</span>
    </div>
  );
}

