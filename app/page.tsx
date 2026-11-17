import Link from "next/link";
import { getSession } from "@/lib/session";
import AlphabetWall from "@/components/AlphabetWall";
import HeroStage from "@/components/HeroStage";
import { primaryBtn, secondaryBtn } from "@/components/ui";

const features = [
  { title: "Live speech captions", body: "The teacher speaks and every student sees the words within moments. Choose word-by-word browser recognition or the more accurate open-source Whisper engine." },
  { title: "Fingerspelling recognition", body: "The camera reads the ASL hand alphabet on the student's own device and turns it into words that join the class feed. No video is uploaded." },
  { title: "Type a question", body: "Students who prefer to type can send a question to the class at any point, and it appears alongside the captions." },
  { title: "Made to be read", body: "Three themes including high contrast, adjustable text size, a big-caption mode for projectors, and full keyboard and screen reader support." },
  { title: "Review afterwards", body: "Every lecture is saved. Search it, flag the lines that matter, download TXT or SRT subtitles and read the teacher's notes." },
  { title: "Learn to sign", body: "A built-in guide to the alphabet with a camera coach that tells you when your handshape is right." },
];

export default async function Home() {
  const session = await getSession();
  const home = session ? (session.role === "ADMIN" ? "/admin" : "/dashboard") : "/register";
  const homeLabel = session ? (session.role === "ADMIN" ? "Go to admin panel" : "Go to dashboard") : "Create an account";

  return (
    <main id="main">
      <section className="relative isolate">
        <AlphabetWall />
        <div className="mx-auto grid max-w-7xl items-center gap-12 px-4 py-14 lg:grid-cols-[1fr_1.05fr] lg:py-24">
          <div>
            <h1 className="max-w-[16ch] text-5xl font-extrabold sm:text-6xl">Every word of the lecture, on screen as it&apos;s said.</h1>
            <p className="mt-6 max-w-[52ch] text-xl text-muted">
              Teachers speak and captions appear on every student&apos;s device. Students who sign can fingerspell back, and their words join the same feed.
              Everything is saved so it can be reviewed later.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/try" className={primaryBtn}>Try sign language &amp; speech to text</Link>
              <Link href="/learn" className={secondaryBtn}>Learn to fingerspell</Link>
            </div>
            <p className="mt-4 text-muted">
              <Link href={home} className="font-medium text-ink underline underline-offset-4">{homeLabel}</Link>
              {!session && <> or <Link href="/login" className="font-medium text-ink underline underline-offset-4">sign in</Link></>}
            </p>
          </div>
          <HeroStage />
        </div>
      </section>

      <section aria-labelledby="features" className="mx-auto max-w-7xl px-4 py-16">
        <h2 id="features" className="max-w-[22ch] text-3xl font-bold sm:text-4xl">What a lecture looks like with it</h2>
        <dl className="mt-10 grid gap-x-12 sm:grid-cols-2 lg:grid-cols-3">
          {features.map((f) => (
            <div key={f.title} className="border-t border-line py-6">
              <dt className="font-display text-xl font-bold">{f.title}</dt>
              <dd className="mt-2 max-w-[46ch] text-muted">{f.body}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="mx-auto max-w-7xl px-4">
        <div className="rounded-2xl bg-stage px-6 py-12 text-stage-ink sm:px-12">
          <h2 className="max-w-[24ch] text-3xl font-bold sm:text-4xl">Not sure it will understand you? Test it first.</h2>
          <p className="mt-3 max-w-[56ch] text-white/80">The demo needs no account and saves nothing. Speak into the microphone, or hold up a hand and watch the letters appear.</p>
          <Link href="/try" className="mt-6 inline-flex min-h-11 items-center rounded-md bg-caption px-5 font-semibold text-on-caption hover:brightness-95">Open the demo</Link>
        </div>
      </section>
    </main>
  );
}
