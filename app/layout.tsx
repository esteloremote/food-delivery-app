import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata = {
  title: "Boost Out | Eat · Drink · Save — Off-Peak Discounts",
  description:
    "Δυναμικές εκπτώσεις σε πραγματικό χρόνο για εστιατόρια, καφέ & μπαρ.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="el">
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased bg-surface text-text-main min-h-screen`}
      >
        {children}
      </body>
    </html>
  );
}