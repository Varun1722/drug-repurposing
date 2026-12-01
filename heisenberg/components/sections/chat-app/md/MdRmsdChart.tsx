import { MD_STABLE_RMSD } from "./useMdRun";

/**
 * Interface RMSD vs. production time — hand-drawn 320×140 SVG like the source
 * (no chart library): axes, the dashed 3 Å "stable ≤" line, the series and its
 * last point.
 */
export function MdRmsdChart({
  series,
  productionNs,
  testId = "md-tool-rmsd-chart",
}: {
  series: readonly (readonly [number, number])[];
  productionNs?: number;
  testId?: string;
}) {
  if (!series.length) return null;
  const xMax = Math.max(productionNs ?? 0, ...series.map((p) => p[0]), 1);
  const yMax = 1.1 * Math.max(3.5, ...series.map((p) => p[1]));
  const x = (v: number) => 30 + (v / xMax) * 282;
  const y = (v: number) => 120 - (v / yMax) * 110;
  const points = series.map((p) => `${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`).join(" ");
  const threshold = y(MD_STABLE_RMSD);
  const last = series[series.length - 1];

  return (
    <svg
      aria-label="Live interface RMSD"
      className="mt-2 w-full max-w-[320px]"
      data-testid={testId}
      height={140}
      role="img"
      viewBox="0 0 320 140"
      width={320}
    >
      <line className="stroke-border" x1={30} x2={30} y1={10} y2={120} />
      <line className="stroke-border" x1={30} x2={312} y1={120} y2={120} />
      <line className="stroke-rose-400" strokeDasharray="4 3" x1={30} x2={312} y1={threshold} y2={threshold} />
      <text className="fill-rose-400 text-[9px]" textAnchor="end" x={312} y={threshold - 2}>
        3 Å (stable ≤)
      </text>
      <polyline className="fill-none stroke-primary" points={points} strokeWidth={1.5} />
      <circle className="fill-primary" cx={x(last[0])} cy={y(last[1])} r={2.5} />
      <text className="fill-muted-foreground text-[9px]" textAnchor="end" x={27} y={14}>
        {yMax.toFixed(1)}
      </text>
      <text className="fill-muted-foreground text-[9px]" textAnchor="end" x={27} y={120}>
        0
      </text>
      <text className="fill-muted-foreground text-[9px]" textAnchor="end" x={312} y={134}>
        {xMax.toFixed(0)} ns
      </text>
    </svg>
  );
}
