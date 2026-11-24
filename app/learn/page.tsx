import type { Metadata } from "next";
import Link from "next/link";
import AlphabetWall from "@/components/AlphabetWall";
import LearnApp from "@/components/LearnApp";
import { COMMON_SIGNS, videoSearchUrl } from "@/lib/aslData";
import { primaryBtn } from "@/components/ui";

export const metadata: Metadata = {
  title: "Learn sign language",
  description: "Learn the ASL fingerspelling alphabet, then practise with a camera coach that tells you when your handshape is right.",
};

const tips = [
  ["Fingerspelling is one part of ASL.", "It is mostly used for names, places and words that have no sign. ASL itself has its own grammar, facial expressions and whole-word signs."],
  ["Keep your hand still and in one place.", "Spell with the hand near your shoulder, palm toward the other person, and let only your fingers move."],
  ["Spell smoothly, not letter by letter.", "Fluent signers read the shape of a whole word. Aim for an even rhythm and a tiny pause between words."],
  ["Double letters get a small bounce.", "For the two Ls in “hello”, tap the hand slightly or open it a little between them."],
];

export default function LearnPage() {
  return (
    <main id="main">
      <section className="relative isolate">
        <AlphabetWall />
        <div className="mx-auto max-w-7xl px-4 pb-12 pt-14">
          <h1 className="max-w-[18ch] text-5xl font-extrabold sm:text-6xl">Learn to fingerspell in American Sign Language</h1>
          <p className="mt-5 max-w-[56ch] text-xl text-muted">
            Start with the alphabet, then let the camera coach tell you when your handshape is right. It takes a few minutes to learn the first letters.
          </p>
          <nav aria-label="On this page" className="mt-8 flex flex-wrap gap-3">
            <a href="#alphabet" className={primaryBtn}>The alphabet</a>
            <a href="#watch" className="inline-flex min-h-11 items-center rounded-md border border-line-strong bg-surface px-4 font-medium hover:bg-line">Watch a word</a>
            <a href="#practice" className="inline-flex min-h-11 items-center rounded-md border border-line-strong bg-surface px-4 font-medium hover:bg-line">Practise with camera</a>
            <a href="#common" className="inline-flex min-h-11 items-center rounded-md border border-line-strong bg-surface px-4 font-medium hover:bg-line">Everyday signs</a>
          </nav>
        </div>
      </section>

      <div className="mx-auto max-w-7xl space-y-20 px-4 pb-8">
        <LearnApp />

        <section id="common" aria-labelledby="common-h" className="scroll-mt-24">
          <h2 id="common-h" className="text-3xl font-bold">Everyday signs</h2>
          <p className="mt-2 max-w-[62ch] text-muted">
            These are everyday whole-word signs. The live sign translator recognises them (including two-handed &ldquo;Help&rdquo; and
            &ldquo;I love you&rdquo;) alongside fingerspelling, and you can also teach your own signs under <Link href="/signs" className="text-ink underline underline-offset-4">My signs</Link>.
            Signs vary between regions and communities, so use these as a starting point and learn from a Deaf teacher or a video.
          </p>
          <dl className="mt-8 grid gap-x-12 sm:grid-cols-2">
            {COMMON_SIGNS.map((s) => (
              <div key={s.word} className="border-t border-line py-5">
                <dt className="font-display text-xl font-bold">{s.word}</dt>
                <dd className="mt-1 max-w-[52ch] text-muted">{s.how}</dd>
                <dd className="mt-2"><a href={videoSearchUrl(`ASL sign for ${s.word}`)} target="_blank" rel="noopener noreferrer" className="font-medium underline underline-offset-4">Watch videos of &ldquo;{s.word}&rdquo; (opens a YouTube search)</a></dd>
              </div>
            ))}
          </dl>
        </section>

        <section aria-labelledby="tips-h">
          <h2 id="tips-h" className="text-3xl font-bold">Good to know</h2>
          <dl className="mt-8 grid gap-x-12 sm:grid-cols-2">
            {tips.map(([t, b]) => (
              <div key={t} className="border-t border-line py-5">
                <dt className="font-display text-xl font-bold">{t}</dt>
                <dd className="mt-1 max-w-[52ch] text-muted">{b}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section aria-labelledby="more-h" className="max-w-3xl">
          <h2 id="more-h" className="text-3xl font-bold">See the handshapes</h2>
          <p className="mt-2 text-muted">
            The hand drawings on this page are public-domain artwork (credits in <code>public/asl/ATTRIBUTION.md</code>). For video and full charts, these sites have free lessons:
          </p>
          <ul className="mt-4 space-y-2">
            <li><a href="https://lifeprint.com/asl101/topics/wallpaper1.htm" target="_blank" rel="noopener noreferrer" className="font-medium underline underline-offset-4">Lifeprint: the fingerspelled alphabet (opens in a new tab)</a></li>
            <li><a href="https://en.wikipedia.org/wiki/American_manual_alphabet" target="_blank" rel="noopener noreferrer" className="font-medium underline underline-offset-4">Wikipedia: American manual alphabet (opens in a new tab)</a></li>
          </ul>
          <p className="mt-6">Ready to use it with real speech? <Link href="/try" className="font-medium underline underline-offset-4">Open the demo</Link>.</p>
        </section>
      </div>
    </main>
  );
}
