import Link from "next/link";
export default function NotFound() {
  return (
    <main id="main" className="mx-auto max-w-xl p-8">
      <h1 className="text-2xl font-bold">We couldn&apos;t find that page</h1>
      <p className="mt-2">The classroom or lecture may have been removed, or the link is incorrect.</p>
      <Link href="/dashboard" className="mt-4 inline-flex min-h-11 items-center rounded-md bg-primary px-5 font-semibold text-on-primary">Back to dashboard</Link>
    </main>
  );
}
