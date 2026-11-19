import type { Metadata } from "next";
import Link from "next/link";
import AuthForm from "@/components/AuthForm";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Create account" };

export default function RegisterPage() {
  return (
    <>
      <h1 className="mb-6 text-3xl font-bold">Create your account</h1>
      <AuthForm mode="register" inviteRequired={!!process.env.TEACHER_INVITE_CODE} />
      <p className="mt-6 text-sm">Already registered? <Link href="/login" className="underline underline-offset-4">Sign in</Link></p>
    </>
  );
}
