/** Decorative background: the fingerspelling alphabet as oversized, barely-there letters. Hidden from assistive tech. */
const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".repeat(4).split("");

export default function AlphabetWall({ className = "" }: { className?: string }) {
  return (
    <div aria-hidden className={`wall pointer-events-none absolute inset-0 -z-10 select-none overflow-hidden ${className}`}>
      <div className="grid grid-cols-5 gap-x-2 font-display text-[clamp(4rem,8vw,7.5rem)] font-extrabold leading-[1.02] text-ink/[0.05] sm:grid-cols-8 lg:grid-cols-13">
        {LETTERS.map((l, i) => <span key={i} className="text-center">{l}</span>)}
      </div>
    </div>
  );
}
