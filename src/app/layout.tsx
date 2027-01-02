import type { Metadata } from "next";
import { Bricolage_Grotesque, Manrope } from "next/font/google";
import { OfflineStart } from "@/components/offline/offline-start";
import { INSTALL_SCRIPT } from "@/lib/install";
import { THEME_SCRIPT } from "@/lib/theme";
import "./globals.css";

const bricolage = Bricolage_Grotesque({
  variable: "--font-bricolage",
  subsets: ["latin", "latin-ext", "vietnamese"],
});

const manrope = Manrope({
  variable: "--font-manrope",
  subsets: ["latin", "latin-ext", "vietnamese"],
});

export const metadata: Metadata = {
  title: "Sidequest",
  description: "Plan trips together and split costs without the awkward chats.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      // The script below may add data-theme before React starts.
      suppressHydrationWarning
      className={`${bricolage.variable} ${manrope.variable} h-full antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
        {/* Can't wait for React: Android offers to install once, and early. */}
        <script dangerouslySetInnerHTML={{ __html: INSTALL_SCRIPT }} />
      </head>
      <body className="min-h-full flex flex-col">
        {children}
        <OfflineStart />
      </body>
    </html>
  );
}
