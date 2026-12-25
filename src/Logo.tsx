const PULSE = "M338 604h82l40-58 56 112 48-86 26 32h96";

/** The app icon as live SVG, so the intro can move its parts. Keep in step with icon.svg. */
export function Logo() {
  return (
    <svg className="logo" viewBox="100 100 824 824" aria-hidden="true">
      <defs>
        <linearGradient id="logo-bg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#3b3588" />
          <stop offset="1" stopColor="#15122f" />
        </linearGradient>
        <radialGradient id="logo-halo" cx="512" cy="540" r="420" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#5dcaa5" stopOpacity=".34" />
          <stop offset="1" stopColor="#5dcaa5" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="logo-head" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#a4f3d3" />
          <stop offset="1" stopColor="#35b48a" />
        </linearGradient>
      </defs>
      <rect x="100" y="100" width="824" height="824" rx="186" fill="url(#logo-bg)" />
      <rect x="100" y="100" width="824" height="824" rx="186" fill="url(#logo-halo)" />
      <rect x="103" y="103" width="818" height="818" rx="183" fill="none" stroke="#fff" strokeOpacity=".16" strokeWidth="6" />
      <g className="logo-head">
        <path className="logo-antenna left" d="M368 408 310 304" />
        <path className="logo-antenna right" d="M656 408 714 304" />
        <path d="M236 614a276 276 0 0 1 552 0v72a72 72 0 0 1-72 72H308a72 72 0 0 1-72-72z" fill="url(#logo-head)" />
        <rect x="290" y="504" width="444" height="196" rx="76" fill="#14112c" />
        <path className="logo-pulse glow" d={PULSE} pathLength={1} />
        <path className="logo-pulse" d={PULSE} pathLength={1} />
      </g>
    </svg>
  );
}
