import { clock } from "./format";
import type { Point } from "./recording";

const W = 600;
const H = 96;
/** Readings further apart than this are drawn as a gap, such as while the app was off screen. */
const GAP_SECONDS = 8;

type Props = { label: string; lines: Point[][]; seconds: number; max: number; maxLabel: string; color: string };

/** A finished recording. With two lines, the first is the earlier one. */
export function Plot({ label, lines, seconds, max, maxLabel, color }: Props) {
  const path = (points: Point[]) =>
    points
      .map(([t, v], i) => {
        const joined = i > 0 && t - points[i - 1][0] <= GAP_SECONDS;
        return `${joined ? "L" : "M"}${((t / seconds) * W).toFixed(1)} ${(H - Math.min(1, v / max) * (H - 4)).toFixed(1)}`;
      })
      .join("");
  return (
    <div className="chart" style={{ color }}>
      <span className="chart-max">{maxLabel}</span>
      <div className="plot still" role="img" aria-label={label}>
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
          {lines.map((points, i) => (
            <path key={i} className={`line ${lines.length > 1 && i === 0 ? "before" : ""}`} d={path(points)} />
          ))}
        </svg>
      </div>
      <div className="times"><span>0:00</span><span>{clock(seconds)}</span></div>
    </div>
  );
}
