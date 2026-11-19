import type { Metadata } from "next";
import Link from "next/link";
import AuthForm from "@/components/AuthForm";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; verified?: string; reset?: string }> }) {
  const { next, verified, reset } = await searchParams;
  return (
    <>
      <h1 className="mb-6 text-3xl font-bold">Sign in</h1>
      {verified && <p role="status" className="mb-4 rounded border border-good p-3 font-medium text-good">Your email is confirmed. You can sign in now.</p>}
      {reset && <p role="status" className="mb-4 rounded border border-good p-3 font-medium text-good">Your password was changed. Sign in with the new one.</p>}
      <AuthForm mode="login" next={next} />
      <p className="mt-6 text-sm">New here? <Link href="/register" className="underline underline-offset-4">Create an account</Link></p>
    </>
  );
}
