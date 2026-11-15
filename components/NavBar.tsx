import Image from "next/image";
import Link from "next/link";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/session";
import { logout } from "@/actions/auth";
import ThemeToggle from "@/components/ThemeToggle";
import { primaryBtn, secondaryBtn } from "@/components/ui";

const linkCls = "inline-flex min-h-11 items-center px-2 font-medium underline-offset-8 hover:underline";

export default async function NavBar() {
  const session = await getSession();
  const user = session && (await prisma.user.findUnique({ where: { id: session.userId }, select: { name: true, role: true } }));

  const links = user
    ? [
        user.role === "ADMIN" ? { href: "/admin", label: "Admin panel" } : { href: "/dashboard", label: "Dashboard" },
        { href: "/learn", label: "Learn signing" },
        { href: "/try", label: "Try it out" },
        { href: "/lectures", label: "Lectures" },
        ...(user.role !== "ADMIN" ? [{ href: "/dashboard/settings", label: "Accessibility" }] : []),
      ]
    : [{ href: "/learn", label: "Learn signing" }, { href: "/try", label: "Try it out" }];

  return (
    <header className="z-40 border-b border-line bg-paper/90 backdrop-blur sm:sticky sm:top-0">{/* sticky only on larger screens: on a phone it would cover a fifth of the captions */}
      <nav aria-label="Main" className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2">
        <Link href="/" className="mr-2 flex items-center gap-2 font-display text-xl font-bold">
          <Image src="/logo.png" alt="" width={32} height={32} priority />
          Classroom Captions
        </Link>
        <ul className="flex flex-wrap items-center">
          {links.map((l) => <li key={l.href}><Link href={l.href} className={linkCls}>{l.label}</Link></li>)}
        </ul>
        <div className="ml-auto flex flex-wrap items-center gap-3">
          <ThemeToggle />
          {user ? (
            <>
              <Link href="/account" className="hidden text-sm text-muted underline-offset-4 hover:underline sm:inline">{user.name} · {user.role === "ADMIN" ? "Admin" : user.role === "TEACHER" ? "Teacher" : "Student"}</Link>
              <form action={logout}><button className={secondaryBtn}>Sign out</button></form>
            </>
          ) : (
            <>
              <Link href="/login" className={secondaryBtn}>Sign in</Link>
              <Link href="/register" className={`${primaryBtn} max-sm:hidden`}>Create account</Link>
            </>
          )}
        </div>
      </nav>
    </header>
  );
}
