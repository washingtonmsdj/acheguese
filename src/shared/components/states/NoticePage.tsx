import type { ReactNode } from "react";
import { Link } from "react-router-dom";

import { AchegueMark } from "@/shared/components/branding/AchegueMark";
import { cn } from "@/shared/utils/cn";

export interface NoticeAction {
  label: string;
  /** Destino interno. Sem ele, o botão chama onClick. */
  to?: string;
  onClick?: () => void;
  busy?: boolean;
}

interface NoticePageProps {
  title: string;
  children?: ReactNode;
  primary?: NoticeAction;
  secondary?: NoticeAction;
  /** Erro de leitura: o leitor de tela anuncia assim que aparece. */
  alert?: boolean;
  className?: string;
}

const PRIMARY =
  "bg-territory-brand text-territory-on-brand hover:bg-territory-brand-strong";
const SECONDARY =
  "border border-territory-border bg-territory-surface text-territory-ink hover:bg-territory-raised";

function Action({ action, tone }: { action: NoticeAction; tone: string }) {
  const className = cn(
    "inline-flex min-h-12 items-center justify-center rounded-full px-6 py-2.5 text-center font-semibold leading-snug transition-colors disabled:opacity-60",
    tone,
  );
  if (action.to) {
    return (
      <Link to={action.to} className={className}>
        {action.label}
      </Link>
    );
  }
  return (
    <button
      type="button"
      onClick={action.onClick}
      disabled={action.busy}
      aria-busy={action.busy}
      className={className}
    >
      {action.label}
    </button>
  );
}

/** Tela de uma mensagem só: não encontrado, falha de leitura, em breve. */
export function NoticePage({
  title,
  children,
  primary,
  secondary,
  alert = false,
  className,
}: NoticePageProps) {
  return (
    <main
      tabIndex={-1}
      data-skip-target
      className={cn(
        "flex min-h-[calc(100dvh-9rem)] items-center bg-territory-canvas text-territory-ink focus:outline-none",
        className,
      )}
    >
      <div
        role={alert ? "alert" : undefined}
        className="mx-auto w-[min(100%_-_2rem,30rem)] py-10"
      >
        <AchegueMark className="h-12 w-12 fill-territory-brand" />
        <h1 className="mb-0 mt-6 text-balance text-[2rem] font-semibold leading-tight tracking-[-0.02em] text-territory-ink">
          {title}
        </h1>
        {children ? (
          <div className="mt-3 text-territory-muted-strong">{children}</div>
        ) : null}
        {primary || secondary ? (
          <div className="mt-7 flex flex-wrap gap-3">
            {primary ? <Action action={primary} tone={PRIMARY} /> : null}
            {secondary ? <Action action={secondary} tone={SECONDARY} /> : null}
          </div>
        ) : null}
      </div>
    </main>
  );
}

/** Espera de tela inteira, sem prometer resultado. */
export function NoticeLoading({ label }: { label: string }) {
  return (
    <main
      role="status"
      aria-busy="true"
      className="grid min-h-[calc(100dvh-9rem)] place-content-center justify-items-center gap-4 bg-territory-canvas px-6 text-center text-territory-muted-strong"
    >
      <AchegueMark className="h-10 w-10 animate-pulse fill-territory-brand motion-reduce:animate-none" />
      <p className="mb-0">{label}</p>
    </main>
  );
}
