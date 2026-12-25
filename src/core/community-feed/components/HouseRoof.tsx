import type { ReactNode } from "react";

/** Quatro coberturas que se repetem: laje com caixa d'água, meia-água, duas águas e laje com varal. */
const ROOFS: readonly ReactNode[] = [
  <>
    <path d="M0 18V13h86v5z" />
    <path d="M12 13V4.5q0-2 2-2h15q2 0 2 2V13z" fill="#4d8dff" />
    <path
      d="M10.5 2.5h22"
      fill="none"
      stroke="#2f6fe6"
      strokeWidth="2.5"
      strokeLinecap="round"
    />
  </>,
  <>
    <path d="M0 18v-4L86 3v15z" />
    <path data-tile="" d="M-1 14.5 87 3" strokeWidth="5" />
  </>,
  <>
    <path d="M2 18 43 3l41 15z" />
    <path
      data-tile=""
      d="M0 18 43 3l43 15"
      strokeWidth="5"
      strokeLinejoin="round"
    />
  </>,
  <>
    <path d="M0 18V13h86v5z" />
    <path
      data-tile=""
      d="M4 13V6M18 13V6M32 13V6M46 13V6M2 6h46"
      strokeWidth="2"
    />
    <path
      d="M66 13V1M60 4h12M62 1l8 6"
      fill="none"
      stroke="#8b97ad"
      strokeWidth="1.5"
    />
  </>,
];

/** O telhado de uma casa do morro; a cor vem de `--type` (community-type). */
export function HouseRoof({ index }: { index: number }) {
  return (
    <svg
      className="community-house__roof"
      viewBox="0 0 86 18"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      {ROOFS.at(index % ROOFS.length)}
    </svg>
  );
}
