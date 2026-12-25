import "./BusinessHouse.css";

interface BusinessHouseProps {
  /** Quantas partes da página já estão prontas: cada uma acende uma janela. */
  lit: number;
  total: number;
  className?: string;
}

/**
 * A casa da empresa no morro. Cada parte pronta da página acende uma janela;
 * com tudo pronto, a porta abre. É desenho: o número vem escrito ao lado.
 */
export function BusinessHouse({ lit, total, className = "" }: BusinessHouseProps) {
  const columns = total > 4 ? 3 : total;
  const rows = Math.ceil(total / columns);
  const gap = 112 / columns;
  const doorTop = 28 + rows * 22;

  return (
    <svg
      className={`business-house ${className}`.trim()}
      viewBox={`0 0 128 ${doorTop + 24}`}
      aria-hidden="true"
      data-complete={lit >= total ? "true" : undefined}
    >
      <path className="business-house__tank" d="M84 14V5q0-2 2-2h20q2 0 2 2v9z" />
      <path className="business-house__wall" d={`M8 18h112v${doorTop + 6}H8z`} />
      <path className="business-house__slab" d="M4 13h120v7H4z" />
      {Array.from({ length: total }, (_, index) => (
        <rect
          key={index}
          className="business-house__window"
          data-lit={index < lit ? "true" : undefined}
          x={8 + gap * (index % columns) + (gap - 18) / 2}
          y={28 + Math.floor(index / columns) * 22}
          width="18"
          height="14"
          rx="3"
        />
      ))}
      <rect className="business-house__door" x="54" y={doorTop} width="20" height="26" rx="3" />
    </svg>
  );
}
