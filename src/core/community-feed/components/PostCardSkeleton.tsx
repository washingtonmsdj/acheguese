const BLOCK = "animate-pulse rounded bg-muted motion-reduce:animate-none";

/** Espaço do post enquanto ele carrega, com as mesmas medidas do cartão real. */
export function PostCardSkeleton() {
  return (
    <div aria-hidden="true" className="border-t border-border py-4">
      <div className="flex items-center gap-3">
        <div
          className={`${BLOCK} h-[2.375rem] w-[2.375rem] shrink-0 !rounded-full`}
        />
        <div className="min-w-0 flex-1 space-y-2">
          <div className={`${BLOCK} h-4 w-32`} />
          <div className={`${BLOCK} h-3 w-44`} />
        </div>
      </div>
      <div className="mt-4 space-y-2">
        <div className={`${BLOCK} h-4 w-full`} />
        <div className={`${BLOCK} h-4 w-4/6`} />
      </div>
      <div className="mt-5 flex gap-6">
        <div className={`${BLOCK} h-5 w-10`} />
        <div className={`${BLOCK} h-5 w-10`} />
      </div>
    </div>
  );
}
