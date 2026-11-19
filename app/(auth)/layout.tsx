import AlphabetWall from "@/components/AlphabetWall";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main id="main" className="relative isolate">
      <AlphabetWall />
      <div className="mx-auto max-w-md px-4 py-12">
        <div className="rounded-2xl border border-line bg-surface p-6 shadow-sm sm:p-8">{children}</div>
      </div>
    </main>
  );
}
