import type { LucideIcon } from "lucide-react";
import { ChevronRight } from "lucide-react";
import { Link } from "react-router-dom";

import { NeighborhoodHill } from "@/shared/components/branding/NeighborhoodHill";

export interface PlaceListItem {
  id: string;
  name: string;
  detail: string;
  to: string;
}

/** Lista de lugares de um nível acima do bairro: estados do país, cidades do estado. */
export function PlaceListPage({
  title,
  lead,
  icon: Icon,
  items,
  emptyText,
  note,
}: {
  title: string;
  lead: string;
  icon: LucideIcon;
  items: readonly PlaceListItem[];
  emptyText: string;
  note: string;
}) {
  return (
    <main className="mx-auto w-[min(100%_-_2rem,40rem)] pb-10 pt-6 text-territory-ink">
      <h1 className="mb-0 mt-0 text-balance text-[2rem] font-semibold leading-tight tracking-[-0.02em]">
        {title}
      </h1>
      <p className="mb-0 mt-2 text-territory-muted-strong">{lead}</p>
      <NeighborhoodHill street className="mt-6 block w-full" />
      {items.length === 0 ? (
        <p className="mb-0 mt-6 text-territory-muted-strong">{emptyText}</p>
      ) : (
        <ul className="m-0 mt-2 list-none divide-y divide-territory-border p-0">
          {items.map((item) => (
            <li key={item.id}>
              <Link
                to={item.to}
                className="flex min-h-[4.5rem] items-center gap-4 py-3"
              >
                <span className="grid h-11 w-11 flex-none place-items-center rounded-xl bg-accent text-accent-foreground">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{item.name}</span>
                  <span className="block text-sm text-territory-muted">
                    {item.detail}
                  </span>
                </span>
                <ChevronRight
                  className="h-5 w-5 flex-none text-territory-muted"
                  aria-hidden="true"
                />
              </Link>
            </li>
          ))}
        </ul>
      )}
      <p className="mb-0 mt-6 text-sm text-territory-muted">{note}</p>
    </main>
  );
}
