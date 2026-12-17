import type { Metadata, Viewport } from "next";
import { Geist } from "next/font/google";
import { cookies } from "next/headers";
import { Splash } from "@/components/brand";
import "./globals.css";
import "./dark.css";

const geist = Geist({ variable: "--font-geist-sans", subsets: ["latin", "cyrillic"] });

export const metadata: Metadata = {
  title: "KrilTrans",
  description: "Керування автопарком: фури, причепи, водії, документи, витрати, календар",
  appleWebApp: { capable: true, title: "KrilTrans", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ecebe6" },
    { media: "(prefers-color-scheme: dark)", color: "#0b0b0c" },
  ],
  width: "device-width",
  initialScale: 1,
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const theme = (await cookies()).get("kt_theme")?.value;
  const themeClass = theme === "dark" ? "dark" : theme === "light" ? "light" : "theme-system";
  return (
    <html lang="uk" className={`${geist.variable} ${themeClass} h-full antialiased`}>
      <body className="min-h-full text-zinc-900">
        <Splash />
        {children}
      </body>
    </html>
  );
}
