// Street cross-section: asphalt with striping, curb & gutter, sidewalk, ADA ramp, school building, cones.
export default function HeroScene() {
  return (
    <svg viewBox="0 0 640 420" className="h-full w-full" role="img" aria-label="Illustration of a finished street section with sidewalk, curb ramp and school building">
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#0b2350" /><stop offset="1" stopColor="#1f3a5f" /></linearGradient>
        <linearGradient id="ac" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#2b3442" /><stop offset="1" stopColor="#1a2029" /></linearGradient>
        <linearGradient id="conc" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#e9ecef" /><stop offset="1" stopColor="#c9ced6" /></linearGradient>
        <pattern id="dome" width="10" height="10" patternUnits="userSpaceOnUse"><circle cx="5" cy="5" r="2.2" fill="#d9a400" /></pattern>
      </defs>
      <rect width="640" height="420" fill="url(#sky)" />
      <circle cx="520" cy="70" r="34" fill="#f3f5f8" opacity=".12" />
      <path d="M0 210 L90 170 L170 195 L260 150 L360 190 L450 160 L560 185 L640 165 V250 H0Z" fill="#0f2c5c" />
      {/* School building */}
      <g>
        <rect x="70" y="150" width="240" height="88" fill="#d8dde5" />
        <rect x="70" y="150" width="240" height="10" fill="#f3f5f8" />
        <rect x="160" y="128" width="60" height="110" fill="#c7ced9" />
        <polygon points="155,128 190,108 225,128" fill="#e4572e" />
        {[90, 120, 240, 270].map((x) => (<rect key={x} x={x} y="176" width="22" height="26" fill="#1f3a5f" />))}
        <rect x="178" y="196" width="24" height="42" fill="#1f3a5f" />
        <rect x="70" y="236" width="240" height="4" fill="#9aa5b6" />
      </g>
      {/* Trees */}
      {[[350, 205], [400, 214], [590, 210]].map(([x, y]) => (
        <g key={x}><rect x={x - 3} y={y} width="6" height="30" fill="#3b2f25" /><circle cx={x} cy={y - 8} r="20" fill="#2f6b4f" /><circle cx={x + 6} cy={y - 14} r="10" fill="#3f8a66" /></g>
      ))}
      {/* Sidewalk */}
      <polygon points="0,240 640,240 640,282 0,282" fill="url(#conc)" />
      {[80, 160, 240, 320, 400, 480, 560].map((x) => (<line key={x} x1={x} y1="240" x2={x - 8} y2="282" stroke="#aeb5c0" strokeWidth="1.5" />))}
      {/* ADA ramp with truncated domes */}
      <polygon points="420,262 500,262 512,292 408,292" fill="#d4d9e0" />
      <rect x="430" y="276" width="60" height="14" fill="url(#dome)" />
      {/* Curb & gutter */}
      <rect x="0" y="282" width="408" height="12" fill="#b9c0cb" />
      <rect x="512" y="282" width="128" height="12" fill="#b9c0cb" />
      <rect x="0" y="294" width="640" height="10" fill="#a3abb8" />
      {/* Asphalt */}
      <rect x="0" y="304" width="640" height="116" fill="url(#ac)" />
      {[20, 120, 220, 320, 420, 520, 620].map((x) => (<rect key={x} x={x} y="358" width="60" height="6" fill="#f3f5f8" />))}
      <rect x="0" y="312" width="640" height="4" fill="#f3f5f8" opacity=".9" />
      {/* Crosswalk */}
      {[440, 456, 472, 488].map((x) => (<rect key={x} x={x} y="318" width="10" height="96" fill="#f3f5f8" opacity=".85" />))}
      {/* Cones */}
      {[90, 140, 190].map((x) => (
        <g key={x} transform={`translate(${x} 372)`}><polygon points="0,0 9,-34 18,0" fill="#e4572e" /><rect x="4" y="-22" width="10" height="5" fill="#f3f5f8" /><rect x="-4" y="0" width="26" height="5" fill="#c3471f" /></g>
      ))}
    </svg>
  );
}
