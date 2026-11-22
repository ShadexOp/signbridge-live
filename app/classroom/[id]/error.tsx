"use client";

import { useEffect } from "react";
import { primaryBtn, secondaryBtn } from "@/components/ui";

/** Turns the most common setup failures into instructions. In production the raw message is hidden by Next.js. */
function hint(message: string): string | null {
  if (/does not exist in the current database|P2021|Environment variable not found: DATABASE_URL/i.test(message))
    return "The database isn't set up yet. In the project folder run: npm run db:setup";
  if (/DNS resolution|os error 10051|unreachable network/i.test(message))
    return "Your computer can't look up the MongoDB address (a DNS problem). In the project folder run: npm run db:expand -- --write   then restart the app.";
  if (/DATABASE_URL|mongodb|P1001|P1012|Server selection|Authentication failed|Can.t reach database/i.test(message))
    return "The app can't reach MongoDB. Run: npm run doctor  (it will tell you what to fix).";
  if (/replica set|transactions/i.test(message))
    return "MongoDB must run as a replica set to save captions. MongoDB Atlas already is one; see docs/MONGODB.md.";
  if (/SESSION_SECRET/i.test(message)) return "SESSION_SECRET is missing. Run: node scripts/setup-env.mjs";
  return null;
}

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  const help = hint(error.message);

  return (
    <main id="main" className="mx-auto max-w-2xl px-4 py-16">
      <h1 className="text-3xl font-bold">Something went wrong</h1>
      <p className="mt-3 text-lg text-muted">The page couldn&apos;t load. Anything already captioned is saved.</p>
      {help && (
        <p role="alert" className="mt-5 rounded-lg border border-line-strong bg-surface p-4 font-medium">{help}</p>
      )}
      <div className="mt-6 flex flex-wrap gap-3">
        <button onClick={reset} className={primaryBtn}>Try again</button>
        <a href="/" className={secondaryBtn}>Go to the home page</a>
      </div>
      {process.env.NODE_ENV !== "production" && (
        <details className="mt-8 text-sm text-muted">
          <summary className="cursor-pointer font-medium">Technical details</summary>
          <pre className="mt-2 overflow-x-auto whitespace-pre-wrap rounded bg-line p-3 text-ink">{error.message}{error.digest ? `\n\ndigest: ${error.digest}` : ""}</pre>
        </details>
      )}
    </main>
  );
}
