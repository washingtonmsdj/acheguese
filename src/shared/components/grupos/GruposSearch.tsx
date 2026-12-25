import React from "react";
import { Search } from "lucide-react";

interface GruposSearchProps {
  searchQuery: string;
  onSearchChange: (query: string) => void;
}

export function GruposSearch({
  searchQuery,
  onSearchChange,
}: GruposSearchProps) {
  return (
    <div className="relative min-w-0">
      <Search
        className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden="true"
      />
      <input
        type="search"
        aria-label="Buscar grupos"
        placeholder="Buscar grupos"
        value={searchQuery}
        onChange={(e) => onSearchChange(e.target.value)}
        className="min-h-11 w-full min-w-0 rounded-full border-0 bg-muted py-2 pl-10 pr-4 text-base text-foreground outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"
      />
    </div>
  );
}
