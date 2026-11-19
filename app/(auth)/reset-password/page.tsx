import type { Metadata } from "next";
import Link from "next/link";
import ResetForm from "@/components/ResetForm";
import { makePorts } from "@/lib/auth/prismaPorts";
import { checkResetToken } from "@/lib/auth/service";
import { primaryBtn } from "@/components/ui";

export const metadata: Metadata = { title: "Choose a new password", robots: { index: false } };

const WHY = { INVALID: "This link isn't valid.", EXPIRED: "This link has expired. Reset links work for one hour.", USED: "This link has already been used." } as const;

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token = "" } = await searchParams;
  const check = await checkResetToken(await makePorts(), token);

  if (!check.ok) {
    return (
      <>
        <h1 className="mb-3 text-3xl font-bold">We can&apos;t use that link</h1>
        <p className="mb-6 text-lg">{WHY[check.code ?? "INVALID"]}</p>
        <Link href="/forgot-password" className={primaryBtn}>Send me a new link</Link>
      </>
    );
  }
  return (
    <>
      <h1 className="mb-6 text-3xl font-bold">Choose a new password</h1>
      <ResetForm token={token} />
    </>
  );
}
