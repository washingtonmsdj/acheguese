import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/shared/utils/cn";
import "./mobilityIdentity.css";

interface TripPathProps {
  /** Saída e destino definidos: a ladeira ganha a cor do serviço. */
  complete?: boolean;
  /** As duas linhas, na ordem: saída e destino. */
  children: ReactNode;
  className?: string;
}

/**
 * Saída e destino ligados por uma ladeira. É o desenho da Mobilidade: a curva
 * lembra o relevo do bairro e aparece sempre que há um trajeto.
 */
export function TripPath({
  complete = false,
  children,
  className,
}: TripPathProps) {
  return (
    <div
      className={cn("mobility-trip", className)}
      data-complete={complete || undefined}
    >
      <svg className="mobility-slope" viewBox="0 0 26 70" aria-hidden="true">
        <path d="M7 11C7 41 19 29 19 59" />
        <circle cx="7" cy="6" r="4.6" />
        <rect x="14.4" y="59.4" width="9.2" height="9.2" rx="2.6" />
      </svg>
      <div className="mobility-trip__stops">{children}</div>
    </div>
  );
}

interface TripOptionRowProps {
  label: string;
  value: string;
  expanded: boolean;
  onToggle: () => void;
  id: string;
  children: ReactNode;
}

/** Linha discreta de ajuste; o editor abre logo abaixo dela. */
export function TripOptionRow({
  label,
  value,
  expanded,
  onToggle,
  id,
  children,
}: TripOptionRowProps) {
  return (
    <div className="border-t border-border">
      <button
        type="button"
        className="flex min-h-[3.125rem] w-full items-center gap-3 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-expanded={expanded}
        aria-controls={expanded ? id : undefined}
        onClick={onToggle}
      >
        <span className="shrink-0 text-[0.9375rem] text-muted-foreground">
          {label}
        </span>
        <span className="min-w-0 flex-1 truncate text-right text-base font-medium text-foreground">
          {value}
        </span>
        <ChevronRight
          className={cn(
            "h-4 w-4 shrink-0 text-muted-foreground transition-transform",
            expanded && "rotate-90",
          )}
          aria-hidden="true"
        />
      </button>
      {expanded ? (
        <div id={id} className="pb-4 pt-1">
          {children}
        </div>
      ) : null}
    </div>
  );
}

interface ServiceTabsProps<T extends string> {
  value: T;
  onChange: (value: T) => void;
  options: readonly { value: T; label: string; icon: LucideIcon }[];
}

export function ServiceTabs<T extends string>({
  value,
  onChange,
  options,
}: ServiceTabsProps<T>) {
  return (
    <div className="mobility-tabs" role="group" aria-label="Serviço">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
        >
          <option.icon className="h-[1.1875rem] w-[1.1875rem]" aria-hidden="true" />
          {option.label}
        </button>
      ))}
    </div>
  );
}
