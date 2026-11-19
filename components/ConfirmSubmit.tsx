"use client";

import type { ReactNode } from "react";

/** A submit button that asks for confirmation first. Place it inside a <form action={serverAction}>. */
export default function ConfirmSubmit({ message, className, children }: { message: string; className?: string; children: ReactNode }) {
  return (
    <button type="submit" className={className} onClick={(e) => { if (!confirm(message)) e.preventDefault(); }}>
      {children}
    </button>
  );
}
