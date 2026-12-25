import { useEffect, useState } from "react";
import { Logo } from "./Logo";
import { reducedMotion } from "./motion";

const HOLD = 2100;
const LEAVE = 520;

type Stage = "playing" | "leaving" | "done";

/** Plays over the app, which is already connecting underneath. Any click or key skips it. */
export function Intro({ children }: { children: React.ReactNode }) {
  const [stage, setStage] = useState<Stage>(reducedMotion() ? "done" : "playing");

  useEffect(() => {
    if (stage === "done") return;
    const next = () => setStage(stage === "playing" ? "leaving" : "done");
    const timer = setTimeout(next, stage === "playing" ? HOLD : LEAVE);
    if (stage === "playing") {
      window.addEventListener("keydown", next);
      window.addEventListener("pointerdown", next);
    }
    return () => {
      clearTimeout(timer);
      window.removeEventListener("keydown", next);
      window.removeEventListener("pointerdown", next);
    };
  }, [stage]);

  return (
    <>
      <div className={stage === "playing" ? "stage waiting" : "stage"} inert={stage === "playing"}>
        {children}
      </div>
      {stage !== "done" && (
        <div className={`intro ${stage}`}>
          <div className="intro-mark">
            <i className="ring" />
            <i className="ring late" />
            <Logo />
          </div>
          <p className="intro-name" aria-label="Droidbeat">
            {[..."Droidbeat"].map((letter, i) => (
              <span key={i} aria-hidden="true" style={{ animationDelay: `${850 + i * 35}ms` }}>
                {letter}
              </span>
            ))}
          </p>
        </div>
      )}
    </>
  );
}
