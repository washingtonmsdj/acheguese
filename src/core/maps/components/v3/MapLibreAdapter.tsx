import { forwardRef, lazy, Suspense } from "react";
import { ErrorBoundary } from "@/shared/components/errors/ErrorBoundary";
import { cn } from "@/shared/utils/cn";
import { loadMapLibreRuntime } from "../../runtime/loadMapLibreRuntime";
import type {
  MapLibreAdapterHandle,
  MapLibreAdapterProps,
} from "./MapLibreAdapterRuntime";

const loadFullAdapterRuntime = async () => {
  const [, adapterModule] = await Promise.all([
    loadMapLibreRuntime(),
    import("./MapLibreAdapterRuntime"),
  ]);

  return { default: adapterModule.MapLibreAdapter };
};

const loadPassiveAdapterRuntime = async () => {
  const [, adapterModule] = await Promise.all([
    loadMapLibreRuntime(),
    import("./MapLibrePassiveRuntime"),
  ]);

  return { default: adapterModule.MapLibrePassiveRuntime };
};

const LazyFullMapLibreRuntime = lazy(loadFullAdapterRuntime);
const LazyPassiveMapLibreRuntime = lazy(loadPassiveAdapterRuntime);

function canUsePassiveRuntime(props: MapLibreAdapterProps): boolean {
  return (
    props.interactive === false &&
    (props.markers?.length ?? 0) === 0 &&
    !props.controls &&
    !props.circle &&
    !props.onMarkerClick &&
    !props.onMapClick &&
    !props.onViewportChange &&
    !props.enableClustering &&
    !props.userLocationMarker?.enabled &&
    !props.radiusControl?.enabled
  );
}

/**
 * Owner público canônico do MapLibre.
 *
 * Mapas passivos recebem um runtime interno enxuto; mapas interativos recebem
 * o runtime completo. Consumidores mantêm uma única API/SSOT.
 */
export const MapLibreAdapter = forwardRef<
  MapLibreAdapterHandle,
  MapLibreAdapterProps
>(function MapLibreAdapter(props, ref) {
  const usePassiveRuntime = canUsePassiveRuntime(props);

  // Aparelho sem aceleração gráfica (ou falha ao baixar o mapa) perde só o
  // mapa: a lista, a busca e o resto da página continuam funcionando.
  return (
    <ErrorBoundary
      fallback={
        <div
          role="status"
          className={cn(
            props.className,
            "flex items-center justify-center bg-territory-canvas p-6 text-center text-territory-ink",
          )}
          style={{ width: "100%", height: "100%" }}
        >
          <p className="max-w-xs text-base">
            O mapa não abriu neste aparelho. O resto da página funciona normalmente.
          </p>
        </div>
      }
    >
      <Suspense
        fallback={
          <div
            className={props.className}
            aria-label="Carregando mapa"
            aria-busy="true"
          />
        }
      >
        {usePassiveRuntime ? (
          <LazyPassiveMapLibreRuntime {...props} ref={ref} />
        ) : (
          <LazyFullMapLibreRuntime {...props} ref={ref} />
        )}
      </Suspense>
    </ErrorBoundary>
  );
});

export type {
  MapLibreAdapterHandle,
  MapLibreAdapterProps,
} from "./MapLibreAdapterRuntime";
