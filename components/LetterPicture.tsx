import { MOTION_TRACES, letterImage } from "@/lib/aslData";

interface Props {
  letter: string;
  className?: string;
  /** Draw the animated movement line for J and Z. Turn off for small thumbnails. */
  animate?: boolean;
}

/**
 * The hand drawing for a letter. Two copies are rendered and CSS shows the one that suits the theme
 * (dark and high-contrast themes get the lighter lines). For J and Z a yellow line traces the movement.
 */
export default function LetterPicture({ letter, className = "", animate = true }: Props) {
  const trace = animate ? MOTION_TRACES[letter] : undefined;

  if (trace) {
    return (
      <svg viewBox={`0 0 ${trace.w} ${trace.h}`} role="img" className={className}
        aria-label={`Handshape for the letter ${letter}. A moving line shows the ${letter} being drawn in the air.`}>
        <image href={letterImage(letter)} width={trace.w} height={trace.h} className="dark:hidden" />
        <image href={letterImage(letter, true)} width={trace.w} height={trace.h} className="hidden dark:block" />
        <path d={trace.d} pathLength={1} className="trace" fill="none" stroke="#12143a" strokeOpacity={0.85} strokeWidth={18} strokeLinecap="round" strokeLinejoin="round" />
        <path d={trace.d} pathLength={1} className="trace" fill="none" stroke="#ffd93d" strokeWidth={9} strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }

  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={letterImage(letter)} alt={`Handshape for the letter ${letter}`} className={`dark:hidden ${className}`} loading="lazy" decoding="async" />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={letterImage(letter, true)} alt="" aria-hidden className={`hidden dark:block ${className}`} loading="lazy" decoding="async" />
    </>
  );
}
