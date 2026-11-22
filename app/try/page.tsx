import type { Metadata } from "next";
import Link from "next/link";
import { SignDemo, SpeechDemo } from "@/components/DemoPanels";

export const metadata: Metadata = {
  title: "Try it out",
  description: "Test live speech-to-text and ASL fingerspelling recognition in your browser. No account needed.",
};

export default function TryPage() {
  return (
    <main id="main" className="mx-auto max-w-6xl space-y-10 px-4 py-10">
      <header className="max-w-3xl">
        <h1 className="text-3xl font-bold">Try it out</h1>
        <p className="mt-2 text-lg">
          Test speech-to-text and sign recognition right here. No account and no lecture needed. Nothing is saved, and
          sign recognition runs on your own device: video never leaves your browser.
        </p>
        <p className="mt-2 text-sm text-muted">
          Your browser will ask for microphone and camera permission. Use Chrome or Edge for the best results.
        </p>
      </header>

      <div className="grid gap-8 lg:grid-cols-2">
        <section aria-labelledby="speech">
          <h2 id="speech" className="text-xl font-semibold">1. Speech to text</h2>
          <ol className="mb-3 mt-1 list-decimal pl-5 text-sm text-muted">
            <li>Press <strong>Start captions</strong> and allow the microphone.</li>
            <li>Speak. Words appear as you say them, and finished sentences collect below.</li>
          </ol>
          <SpeechDemo />
        </section>

        <section aria-labelledby="sign">
          <h2 id="sign" className="text-xl font-semibold">2. Sign language (ASL alphabet)</h2>
          <ol className="mb-3 mt-1 list-decimal pl-5 text-sm text-muted">
            <li>Press <strong>Start camera</strong> and allow it. The first start loads the model and takes a few seconds.</li>
            <li>Hold one hand up. A <strong>green hand skeleton</strong> means it is being tracked, and the large letter shows the current guess.</li>
            <li>Hold a letter steady for about a second to add it. Lower your hand for about a second to finish the word.</li>
          </ol>
          <SignDemo />
          <p className="mt-3 text-sm text-muted">
            Not sure what a letter looks like? Every letter has a picture on the <Link href="/learn#alphabet" className="underline underline-offset-4">Learn page</Link>. The camera reads <strong>letters only</strong>, so whole-word signs such as &ldquo;thank you&rdquo; aren&apos;t recognised: fingerspell the word instead. J and Z need movement and often won&apos;t be detected.
          </p>
        </section>
      </div>

      <p className="border-t border-line pt-6">
        Ready to use it in a class?{" "}
        <Link href="/register" className="underline underline-offset-4">Create an account</Link> or{" "}
        <Link href="/login" className="underline underline-offset-4">sign in</Link>.
      </p>
    </main>
  );
}
