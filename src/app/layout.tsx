import Script from "next/script";
import { THEME_INIT_SCRIPT } from "@/lib/utils/theme";
import { LOCALE_INIT_SCRIPT } from "@/lib/i18n/locale";
import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { Providers } from "./providers";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "GanttV2",
  description: "プロジェクト管理ガントチャートアプリ",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="ja"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <Script id="screen-theme" strategy="beforeInteractive">{THEME_INIT_SCRIPT}</Script>
        <Script id="screen-locale" strategy="beforeInteractive">{LOCALE_INIT_SCRIPT}</Script>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
