"use client";

import { Contrast, Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";

type Theme = "light" | "dark" | "contrast";
const OPTIONS: { value: Theme; label: string; Icon: typeof Sun }[] = [
  { value: "light", label: "Light theme", Icon: Sun },
  { value: "dark", label: "Dark theme", Icon: Moon },
  { value: "contrast", label: "High contrast theme", Icon: Contrast },
];

/** Three-way theme switch. The saved choice is applied before first paint by the script in layout.tsx. */
export default function ThemeToggle() {
  const [theme, setTheme] = useState<Theme | null>(null);

  useEffect(() => {
    setTheme((document.documentElement.dataset.theme as Theme) || "light");
  }, []);

  const choose = (t: Theme) => {
    setTheme(t);
    document.documentElement.dataset.theme = t;
    try { localStorage.setItem("theme", t); } catch { /* private mode: the choice just won't persist */ }
  };

  return (
    <div role="group" aria-label="Colour theme" className="inline-flex rounded-md border border-line-strong p-0.5">
      {OPTIONS.map(({ value, label, Icon }) => (
        <button
          key={value} type="button" onClick={() => choose(value)} aria-pressed={theme === value} aria-label={label} title={label}
          className={`inline-flex h-9 w-9 items-center justify-center rounded ${theme === value ? "bg-primary text-on-primary" : "text-ink hover:bg-line"}`}
        >
          <Icon aria-hidden className="h-4 w-4" />
        </button>
      ))}
    </div>
  );
}
