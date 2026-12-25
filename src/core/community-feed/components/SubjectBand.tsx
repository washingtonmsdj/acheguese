import type { ElementType } from "react";

import { Button } from "@/shared/components/ui/button";

interface SubjectBandProps {
  subject: string;
  icon: ElementType;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  headingLevel?: "h1" | "h2";
}

/** Faixa que diz em que assunto a pessoa está e o que dá para fazer nele. */
export function SubjectBand({
  subject,
  icon: Icon,
  title,
  description,
  actionLabel,
  onAction,
  headingLevel: Heading = "h2",
}: SubjectBandProps) {
  return (
    <div
      className="community-subject -mx-4 flex items-center gap-3 bg-accent px-4 py-3.5 sm:mx-0 sm:rounded-2xl"
      data-subject={subject}
    >
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground">
        <Icon className="h-6 w-6" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <Heading className="text-lg font-medium leading-6 text-foreground">
          {title}
        </Heading>
        <p className="text-sm leading-5 text-foreground/80">{description}</p>
      </div>
      {actionLabel && onAction ? (
        <Button
          type="button"
          onClick={onAction}
          className="h-11 shrink-0 rounded-full px-[1.125rem] text-[0.9375rem] font-medium"
        >
          {actionLabel}
        </Button>
      ) : null}
    </div>
  );
}
