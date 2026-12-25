const W = 600;
const H = 96;

type Props = {
  label: string;
  values: number[];
  /** Changes with each new reading, which starts the next slide. */
  tick: number;
  /** Roughly how long until the next reading, in ms. */
  pace: number;
  slots: number;
  max: number;
  maxLabel: string;
  color: string;
};

export function Chart({ label, values, tick, pace, slots, max, maxLabel, color }: Props) {
  // The oldest point sits one step off the left edge, so sliding never uncovers a gap.
  const step = W / (slots - 2);
  const x = (i: number) => W - (values.length - 1 - i) * step;
  const y = (v: number) => H - Math.min(1, v / max) * (H - 4);
  const line = values.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join("");
  const motion = { "--step": `${100 / (slots - 2)}%`, "--pace": `${pace}ms` } as React.CSSProperties;
  return (
    <div className="chart" style={{ color, ...motion }}>
      <span className="chart-max">{maxLabel}</span>
      <div className="plot" role="img" aria-label={label}>
        {values.length > 1 && (
          <svg key={tick} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
            <path d={`${line}L${W} ${H}L${x(0).toFixed(1)} ${H}Z`} fill="currentColor" opacity="0.14" />
            <path className="line" d={line} />
          </svg>
        )}
      </div>
      {values.length > 1 && (
        <i key={tick} className="tip" style={{ "--from": `${y(values.at(-2)!)}px`, "--to": `${y(values.at(-1)!)}px` } as React.CSSProperties} />
      )}
    </div>
  );
}
