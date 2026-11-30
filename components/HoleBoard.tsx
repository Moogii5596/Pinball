"use client";

/** Grid of numbered holes. Lit holes glow LED red. */
export function HoleBoard({
  holeCount,
  lit,
  onTap,
  disabled = false,
  label,
}: {
  holeCount: number;
  lit: readonly number[];
  onTap: (hole: number) => void;
  disabled?: boolean;
  label: string;
}) {
  const litSet = new Set(lit);
  return (
    <div role="group" aria-label={label} className="grid grid-cols-6 gap-2">
      {Array.from({ length: holeCount }, (_, i) => i + 1).map((hole) => {
        const on = litSet.has(hole);
        return (
          <button
            key={hole}
            type="button"
            disabled={disabled}
            aria-pressed={on}
            aria-label={`${hole}-р нүх${on ? ", ассан" : ""}`}
            onClick={() => onTap(hole)}
            className={`aspect-square min-h-11 rounded-full border-2 text-base font-bold transition disabled:opacity-40 ${
              on
                ? "border-led bg-led text-white shadow-[0_0_14px_2px_rgba(217,38,28,0.75)]"
                : "border-foreground/30 bg-background text-foreground"
            }`}
          >
            {hole}
          </button>
        );
      })}
    </div>
  );
}
