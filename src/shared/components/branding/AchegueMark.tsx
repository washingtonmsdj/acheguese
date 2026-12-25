/** Marca do Achegue-se: quatro casas em volta de um largo. */
export function AchegueMark({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 42 42" aria-hidden="true">
      <path d="M5 7.5C5 5.6 6.6 4 8.5 4h10v14.5H5v-11Z" />
      <path opacity=".35" d="M23.5 4h10C35.4 4 37 5.6 37 7.5v11H23.5V4Z" />
      <path opacity=".35" d="M5 23.5h13.5V38h-10A3.5 3.5 0 0 1 5 34.5v-11Z" />
      <path d="M23.5 23.5H37v11a3.5 3.5 0 0 1-3.5 3.5h-10V23.5Z" />
      <circle className="fill-territory-canvas" cx="21" cy="21" r="6.2" />
    </svg>
  );
}
