import { Skeleton } from "@/components/ui";
export default function Loading() {
  return <main className="mx-auto max-w-3xl space-y-4 p-6" aria-busy="true"><span className="sr-only">Loading…</span><Skeleton className="h-10 w-2/3" /><Skeleton className="h-6 w-full" /><Skeleton className="h-6 w-5/6" /></main>;
}
