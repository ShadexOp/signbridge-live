"use client";

import { useEffect, useState } from "react";
import LetterPicture from "@/components/LetterPicture";

type View = "3d" | "drawing";

/**
 * The big picture for one letter, with a switch between an animated 3D hand and the flat drawing.
 * People who ask their system to reduce motion start on the still drawing and can opt in to the animation.
 */
export default function LetterMedia({ letter, moves }: { letter: string; moves?: boolean }) {
  const [view, setView] = useState<View>("3d");

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) setView("drawing");
  }, []);

  const btn = (v: View, label: string) => (
    <button type="button" onClick={() => setView(v)} aria-pressed={view === v}
      className={`min-h-11 px-3 text-sm font-medium ${view === v ? "bg-primary text-on-primary" : "hover:bg-line"}`}>{label}</button>
  );

  return (
    <div className="shrink-0">
      <div className="flex h-60 w-60 items-center justify-center overflow-hidden rounded-xl bg-[#e6eaf0]">
        {view === "3d" ? (
          // GIF (not next/image): the file is already optimised and must keep animating.
          // eslint-disable-next-line @next/next/no-img-element
          <img key={letter} src={`/asl/gif/${letter.toLowerCase()}.gif`} width={240} height={240} className="h-full w-full object-contain"
            alt={moves ? `Animated 3D hand drawing the letter ${letter} in the air` : `Animated 3D hand showing the letter ${letter} from different angles`} />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-paper p-2">
            <LetterPicture key={letter} letter={letter} className="max-h-full w-auto max-w-full" />
          </div>
        )}
      </div>
      <div role="group" aria-label="Picture type" className="mt-2 inline-flex overflow-hidden rounded-md border border-line-strong">
        {btn("3d", "3D hand")}{btn("drawing", "Drawing")}
      </div>
    </div>
  );
}
