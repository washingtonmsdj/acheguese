import type { ReactNode } from "react";

/** Rótulo, campo, ajuda e erro sempre na mesma ordem. */
export function BusinessField({
  id,
  label,
  required = false,
  hint,
  error,
  aside,
  wide = false,
  children,
}: {
  id: string;
  label: string;
  required?: boolean;
  hint?: ReactNode;
  error?: string;
  /** Texto curto à direita do rótulo, como a contagem de letras. */
  aside?: string;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="biz-field" data-wide={wide ? "true" : undefined}>
      <div className="biz-field__top">
        <label htmlFor={id} className="font-medium">
          {label}
          {required ? <span className="text-destructive" aria-hidden="true"> *</span> : null}
        </label>
        {aside ? <span className="biz-hint">{aside}</span> : null}
      </div>
      {children}
      {error ? <p className="biz-error" role="alert">{error}</p> : hint ? <p className="biz-hint">{hint}</p> : null}
    </div>
  );
}
