import type { Metadata, Viewport } from "next";
import { Barlow, Barlow_Condensed } from "next/font/google";
import "./globals.css";

const barlow = Barlow({ variable: "--font-barlow", subsets: ["latin"], weight: ["400", "500", "600"] });
const condensed = Barlow_Condensed({ variable: "--font-barlow-condensed", subsets: ["latin"], weight: ["600", "700"] });

export const metadata: Metadata = {
  title: { default: "Rosenex Business App", template: "%s | Rosenex" },
  appleWebApp: { capable: true, title: "Rosenex", statusBarStyle: "black-translucent" },
  description:
    "Rosenex is a San Diego Class A General Engineering Contractor delivering civil construction, site development and public works for agencies, school districts, commercial and residential clients.",
};

export const viewport: Viewport = { themeColor: "#001233" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${barlow.variable} ${condensed.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
