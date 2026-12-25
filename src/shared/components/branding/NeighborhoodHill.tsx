import { cn } from "@/shared/utils/cn";
import "./NeighborhoodHill.css";

/**
 * O morro: as casas com as cores dos assuntos do bairro. É o desenho
 * da marca, só ilustração, então não é lido pelo leitor de tela.
 * Cada casa: [assunto, x, y do telhado, largura, tipo de cobertura].
 */
type House = readonly [string, number, number, number, 0 | 1 | 2];

const FLOOR = 260;
const ROWS: readonly (readonly House[])[] = [
  [
    ["achados", 66, 70, 62, 1],
    ["desapego", 132, 44, 58, 0],
    ["favor", 194, 22, 66, 1],
    ["pergunta", 264, 40, 60, 2],
    ["recomendacao", 328, 62, 64, 1],
  ],
  [
    ["evento", 24, 128, 70, 0],
    ["pergunta", 98, 108, 66, 1],
    ["alerta", 168, 90, 74, 2],
    ["recomendacao", 246, 104, 62, 0],
    ["achados", 312, 116, 68, 1],
    ["favor", 384, 134, 64, 2],
  ],
  [
    ["alerta", 0, 190, 76, 1],
    ["recomendacao", 80, 174, 72, 0],
    ["favor", 156, 160, 78, 1],
    ["evento", 238, 172, 74, 2],
    ["pergunta", 316, 178, 78, 0],
    ["desapego", 398, 192, 82, 1],
  ],
];

function Roof({ x, y, width, kind }: { x: number; y: number; width: number; kind: 0 | 1 | 2 }) {
  if (kind === 1) {
    return <path d={`M${x - 3} ${y + 1} ${x + width / 2} ${y - 13} ${x + width + 3} ${y + 1}Z`} />;
  }
  if (kind === 2) {
    return <path d={`M${x + 8} ${y}v-9h${width - 16}v9h-2v-7H${x + 10}v7Z`} />;
  }
  return <path d={`M${x + 10} ${y - 12}h20v12H${x + 10}Z`} />;
}

interface NeighborhoodHillProps {
  className?: string;
  /** Só a rua da frente, para a faixa baixa do topo no celular. */
  street?: boolean;
}

export function NeighborhoodHill({ className, street = false }: NeighborhoodHillProps) {
  return (
    <svg
      data-hill
      className={cn("hill", className)}
      viewBox={street ? "0 142 480 84" : "0 0 480 260"}
      aria-hidden="true"
    >
      {(street ? ROWS.slice(-1) : ROWS).map((row, depth) =>
        row.map(([subject, x, y, width, kind], index) => (
          <g key={`${depth}-${x}`} className="community-type" data-subject={subject}>
            <g className="hill__roof">
              <Roof x={x} y={y} width={width} kind={kind} />
            </g>
            <rect className="hill__wall" x={x} y={y} width={width} height={FLOOR - y} />
            {[0, 1].map((column) => (
              <rect
                key={column}
                className={
                  (index + column + depth) % 3 === 0
                    ? "hill__window hill__window--lit"
                    : "hill__window"
                }
                x={x + 12 + column * (width - 38)}
                y={y + 14}
                width="14"
                height="16"
                rx="2"
              />
            ))}
          </g>
        )),
      )}
    </svg>
  );
}
