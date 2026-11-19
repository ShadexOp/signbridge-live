import type { Metadata } from "next";
import Link from "next/link";
import ForgotForm from "@/components/ForgotForm";

export const metadata: Metadata = { title: "Forgot password" };

export default function ForgotPasswordPage() {
  return (
    <>
      <h1 className="mb-2 text-3xl font-bold">Forgot your password?</h1>
      <p className="mb-6 text-muted">Enter your email and we&apos;ll send you a link to choose a new one.</p>
      <ForgotForm />
      <p className="mt-6 text-sm"><Link href="/login" className="underline underline-offset-4">Back to sign in</Link></p>
    </>
  );
}
