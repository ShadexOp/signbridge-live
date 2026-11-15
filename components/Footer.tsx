import Link from "next/link";

export default function Footer() {
  return (
    <footer className="mt-20 border-t border-line">
      <div className="mx-auto flex max-w-7xl flex-wrap justify-between gap-6 px-4 py-8 text-sm text-muted">
        <p className="max-w-md">
          Captions and fingerspelling recognition support a lecture; they don&apos;t replace a qualified interpreter or captioner.
          Video from the camera is processed on your device and is never uploaded.
        </p>
        <ul className="flex flex-wrap gap-x-6 gap-y-1">
          <li><Link href="/learn" className="underline underline-offset-4">Learn signing</Link></li>
          <li><Link href="/try" className="underline underline-offset-4">Try it out</Link></li>
          <li><Link href="/login" className="underline underline-offset-4">Sign in</Link></li>
        </ul>
      </div>
    </footer>
  );
}
