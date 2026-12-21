import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";

const sans = Plus_Jakarta_Sans({
  variable: "--font-sans-arch",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: "Rosenex Business App", template: "%s | Rosenex" },
  appleWebApp: { capable: true, title: "Rosenex", statusBarStyle: "default" },
  description:
    "Rosenex is a San Diego Class A General Engineering Contractor delivering civil construction, site development and public works for agencies, school districts, commercial and residential clients.",
};

export const viewport: Viewport = { themeColor: "#1A1917" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${sans.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col font-sans">{children}</body>
    </html>
  );
}
