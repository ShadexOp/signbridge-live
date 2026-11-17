import type { CSSProperties } from "react";

const vars = (o: Record<string, string | number>) => o as CSSProperties;

/**
 * The home page's one animated moment: a lecture line is captioned, then a student fingerspells a word.
 * Pure CSS; with reduced motion it simply shows the finished state.
 */
export default function HeroStage() {
  const tiles = ["H", "E", "L", "P"];
  return (
    <div className="overflow-hidden rounded-2xl bg-stage text-stage-ink shadow-[0_30px_60px_-25px_rgba(18,20,58,.55)] ring-1 ring-line">
      <div className="flex items-center justify-between border-b border-white/15 px-5 py-3 text-sm">
        <span className="font-medium">Biology 101 · live captions</span>
        <span className="inline-flex items-center gap-2"><span aria-hidden className="h-2 w-2 rounded-full bg-[#ff5c5c]" />Live</span>
      </div>

      <div className="space-y-6 px-5 py-7 sm:px-8 sm:py-9">
        <div>
          <p className="mb-1 text-sm text-white/70">Teacher</p>
          <p className="reveal-line w-fit font-display text-2xl font-semibold leading-snug sm:text-3xl" style={vars({ "--steps": 40, "--dur": "2.8s", "--delay": "0.4s" })}>
            Next, the enzyme <span className="mark">unzips</span> the DNA strand.
          </p>
        </div>

        <div className="fade-late" style={vars({ "--delay": "3.4s" })}>
          <p className="mb-2 text-sm text-white/70">Sign · Priya</p>
          <div className="flex items-center gap-2" role="img" aria-label="Fingerspelled: H, E, L, P">
            {tiles.map((t, i) => (
              <span
                key={t} aria-hidden
                className="tile-lit inline-flex h-12 w-12 items-center justify-center rounded-md border border-white/30 bg-caption font-display text-xl font-bold text-on-caption"
                style={vars({ "--delay": `${3.6 + i * 0.35}s` })}
              >
                {t}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
