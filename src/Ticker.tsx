import { useEffect, useRef, useState } from "react";
import { reducedMotion } from "./motion";

const DURATION = 450;
const STEP = 45;

/** Rolls from the old number to the new one. Writes to the DOM directly to avoid a render per step. */
export function Ticker({ value, format }: { value: number; format: (value: number) => string }) {
  const span = useRef<HTMLSpanElement>(null);
  const shown = useRef(value);
  const [initial] = useState(() => format(value));

  useEffect(() => {
    const from = shown.current;
    const show = (v: number) => {
      shown.current = v;
      const text = format(v);
      if (span.current!.textContent !== text) span.current!.textContent = text;
    };
    if (from === value || reducedMotion()) return show(value);
    const start = performance.now();
    // A few steps read as rolling. Updating on every screen refresh costs far more CPU.
    const timer = setInterval(() => {
      const t = Math.min(1, (performance.now() - start) / DURATION);
      show(t === 1 ? value : from + (value - from) * (1 - (1 - t) ** 3));
      if (t === 1) clearInterval(timer);
    }, STEP);
    return () => clearInterval(timer);
  }, [value, format]);

  return <span ref={span}>{initial}</span>;
}
