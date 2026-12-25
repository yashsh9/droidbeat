import { useEffect, useEffectEvent } from "react";

/** Runs a task, waits, and repeats, so slow phones never get overlapping requests. */
export function usePoll<T>(
  key: string | null,
  delay: number,
  task: () => Promise<T>,
  onResult: (value: T) => void,
  onError: (message: string) => void,
) {
  const run = useEffectEvent(task);
  const succeed = useEffectEvent(onResult);
  const fail = useEffectEvent(onError);

  useEffect(() => {
    if (key === null) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      try {
        const value = await run();
        if (!stopped) succeed(value);
      } catch (e) {
        if (!stopped) fail(String(e));
      }
      if (!stopped) timer = setTimeout(tick, delay);
    };
    tick();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [key, delay]);
}
