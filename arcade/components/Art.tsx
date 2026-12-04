/** Small hand-drawn style illustrations for the game cards. Wobbly on purpose. */

export function DropArt() {
  return (
    <svg viewBox="0 0 120 90" aria-hidden className="art">
      {[0, 1, 2, 3, 4].map((r) =>
        Array.from({ length: r % 2 ? 5 : 6 }, (_, k) => (
          <circle key={`${r}-${k}`} cx={(r % 2 ? 21 : 11) + k * 20 + ((r * 7 + k * 3) % 3) * 0.4} cy={14 + r * 12} r="2.2" fill={r === 2 && k === 3 ? "#ffd04f" : "#d6a44a"} />
        )),
      )}
      <path d="M62 4 C 60 12, 66 20, 58 30 S 52 44, 61 58" fill="none" stroke="#f3e9d2" strokeOpacity=".35" strokeWidth="1.2" strokeDasharray="2 3" />
      <circle cx="61" cy="60" r="4.5" fill="#f3e9d2" />
      <path d="M4 72 H116 M28 72 V86 M48 72 V86 M58 72 V86 M68 72 V86 M92 72 V86" stroke="#6e4614" strokeWidth="2" />
      <rect x="49" y="74" width="8" height="10" fill="#d0492f" opacity=".7" />
    </svg>
  );
}

export function FlipperArt() {
  return (
    <svg viewBox="0 0 120 90" aria-hidden className="art">
      <circle cx="40" cy="28" r="9" fill="none" stroke="#43d2c0" strokeWidth="2.2" />
      <circle cx="74" cy="22" r="7" fill="none" stroke="#d0492f" strokeWidth="2.2" />
      <circle cx="62" cy="44" r="8" fill="none" stroke="#ffd04f" strokeWidth="2.2" />
      <path d="M22 70 L50 80" stroke="#f3e9d2" strokeWidth="6" strokeLinecap="round" />
      <path d="M98 70 L72 79" stroke="#f3e9d2" strokeWidth="6" strokeLinecap="round" />
      <circle cx="58" cy="62" r="4.5" fill="#f3e9d2" />
    </svg>
  );
}

export function HolesArt() {
  return (
    <svg viewBox="0 0 120 90" aria-hidden className="art">
      {Array.from({ length: 12 }, (_, i) => (
        <circle
          key={i}
          cx={20 + (i % 6) * 16}
          cy={34 + Math.floor(i / 6) * 20}
          r="5.5"
          fill={[1, 3, 4, 8, 10].includes(i) ? "#d0492f" : "none"}
          stroke="#d6a44a"
          strokeWidth="1.4"
        />
      ))}
      <text x="60" y="18" textAnchor="middle" fontSize="11" fontWeight="800" fill="#ffd04f" fontFamily="Unbounded, sans-serif">
        ×6
      </text>
    </svg>
  );
}

export function BricksArt() {
  const colors = ["#d0492f", "#ffd04f", "#43d2c0"];
  return (
    <svg viewBox="0 0 120 90" aria-hidden className="art">
      {[0, 1, 2].map((r) =>
        Array.from({ length: 6 }, (_, k) => (
          <rect key={`${r}-${k}`} x={8 + k * 18 + (r % 2) * 4} y={10 + r * 10} width="15" height="7" rx="1" fill={colors[r]} opacity={(r + k) % 5 === 0 ? 0.15 : 0.85} />
        )),
      )}
      <circle cx="70" cy="56" r="4" fill="#f3e9d2" />
      <rect x="44" y="76" width="32" height="5" rx="2.5" fill="#f3e9d2" />
    </svg>
  );
}
