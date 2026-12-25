import type { ComponentProps, ReactNode } from "react";

import { Button } from "@/shared/components/ui/button";
import { cn } from "@/shared/utils/cn";

interface PostModuleProps {
  label: ReactNode;
  children?: ReactNode;
  className?: string;
  regionLabel?: string;
  /** Assunto que dá a cor da faixa e do botão. */
  subject?: string;
}

/** Faixa na cor do assunto dentro da publicação: uma frase à esquerda, uma ação à direita. */
export function PostModule({
  label,
  children,
  className,
  regionLabel,
  subject,
}: PostModuleProps) {
  return (
    <div
      className={cn(
        "community-subject mt-2.5 flex min-h-[3.75rem] items-center gap-3 rounded-[0.875rem] bg-accent py-2 pl-3.5 pr-3",
        className,
      )}
      data-subject={subject}
      role={regionLabel ? "region" : undefined}
      aria-label={regionLabel}
    >
      <span className="min-w-0 flex-1 text-base text-foreground">{label}</span>
      {children}
    </div>
  );
}

export function PostModuleButton({
  onClick,
  className,
  ...props
}: ComponentProps<typeof Button>) {
  return (
    <Button
      type="button"
      onClick={(event) => {
        event.stopPropagation();
        onClick?.(event);
      }}
      className={cn(
        "h-11 shrink-0 rounded-full px-4 text-[0.9375rem] font-medium",
        className,
      )}
      {...props}
    />
  );
}
