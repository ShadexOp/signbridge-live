import type { Metadata } from "next";
import Link from "next/link";
import ConfirmEmailForm from "@/components/ConfirmEmailForm";
import { makePorts } from "@/lib/auth/prismaPorts";
import { peekToken } from "@/lib/auth/service";
import { primaryBtn } from "@/components/ui";

export const metadata: Metadata = { title: "Confirm your email", robots: { index: false } };

const WHY = { INVALID: "This link isn't valid.", EXPIRED: "This link has expired. Confirmation links work for 24 hours.", USED: "This link has already been used. If you already confirmed, just sign in." } as const;

export default async function VerifyPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token = "" } = await searchParams;
  const check = await peekToken(await makePorts(), token, ["VERIFY_EMAIL", "CHANGE_EMAIL"]);

  if (!check.ok) {
    return (
      <>
        <h1 className="mb-3 text-3xl font-bold">We can&apos;t use that link</h1>
        <p className="mb-6 text-lg">{WHY[check.code]}</p>
        <Link href="/login" className={primaryBtn}>Go to sign in</Link>
      </>
    );
  }
  const changing = check.kind === "CHANGE_EMAIL";
  return (
    <>
      <h1 className="mb-2 text-3xl font-bold">{changing ? "Confirm your new email" : "Confirm your email"}</h1>
      <p className="mb-6 text-muted">{changing ? "Press the button to start using this address for your account." : "One last step. Press the button to finish creating your account."}</p>
      <ConfirmEmailForm token={token} label={changing ? "Confirm new email" : "Confirm my email"} />
    </>
  );
}
