import type { Metadata, Viewport } from "next";
import "@fontsource-variable/bricolage-grotesque";
import "@fontsource/atkinson-hyperlegible-next/400.css";
import "@fontsource/atkinson-hyperlegible-next/500.css";
import "@fontsource/atkinson-hyperlegible-next/700.css";
import NavBar from "@/components/NavBar";
import Footer from "@/components/Footer";
import PwaRegister from "@/components/PwaRegister";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Classroom Captions", template: "%s · Classroom Captions" },
  description: "Live captions for lectures, with speech-to-text and ASL fingerspelling recognition, built for deaf and hard-of-hearing students.",
  applicationName: "Classroom Captions",
  openGraph: { title: "Classroom Captions", description: "Live captions and sign recognition for the classroom.", type: "website" },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#2b22c4" };

// Applies the saved (or system) theme before first paint, so there is no flash of the wrong colours.
const themeScript = `try{var t=localStorage.getItem("theme");if(t!=="light"&&t!=="dark"&&t!=="contrast"){t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"}document.documentElement.dataset.theme=t}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* suppressHydrationWarning: browser extensions can inject their own <script> into <head> before React
            loads, which makes React think this one differs. The script itself never changes. */}
        <script suppressHydrationWarning dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-screen">
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-caption focus:p-3 focus:text-on-caption">
          Skip to main content
        </a>
        <NavBar />
        {children}
        <Footer />
        <PwaRegister />
      </body>
    </html>
  );
}
