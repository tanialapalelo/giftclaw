import type { Metadata, Viewport } from "next";
import { Inter, Press_Start_2P } from "next/font/google";
import { Analytics } from "@vercel/analytics/react";
import { SpeedInsights } from "@vercel/speed-insights/next";
import "./globals.css";

const pixelFont = Press_Start_2P({
  weight: "400",
  subsets: ["latin", "latin-ext"],
  variable: "--font-pixel",
});

const bodyFont = Inter({
  subsets: ["latin", "latin-ext"],
  variable: "--font-body",
});

// Inlined at build time (the Docker image is built with the real domain).
const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";

// Vercel Analytics and Speed Insights only work on Vercel (they post to
// /_vercel/* paths that do not exist when self-hosted), and they record full
// paths including capability links. Off unless the build sets this to "1".
const VERCEL_ANALYTICS = process.env.NEXT_PUBLIC_VERCEL_ANALYTICS === "1";

export const metadata: Metadata = {
  metadataBase: new URL(APP_URL),
  title: {
    default: "GiftClaw: gift ideas in a claw machine",
    template: "%s | GiftClaw",
  },
  description:
    "Describe a friend, get eight gift ideas, and send them a claw machine to play. You find out what to buy, they only get clues. No account needed.",
  keywords: [
    "gift finder",
    "gift ideas",
    "personalized gifts",
    "claw machine game",
    "gift suggestions",
    "secret gift",
  ],
  authors: [{ name: "GiftClaw" }],
  creator: "GiftClaw",
  openGraph: {
    type: "website",
    url: APP_URL,
    siteName: "GiftClaw",
    title: "GiftClaw: gift ideas in a claw machine",
    description:
      "Eight gift ideas in a claw machine. They grab three, you find out what to buy.",
    images: [
      {
        url: "/og-image.png",
        width: 1200,
        height: 630,
        alt: "An arcade claw machine holding a wrapped gift",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "GiftClaw: gift ideas in a claw machine",
    description:
      "Eight gift ideas in a claw machine. They grab three, you find out what to buy.",
    images: ["/og-image.png"],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/icon.svg", type: "image/svg+xml" },
    ],
    apple: "/icon-192.png",
  },
  manifest: "/manifest.webmanifest",
};

export const viewport: Viewport = {
  themeColor: "#030712",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${pixelFont.variable} ${bodyFont.variable}`}>
      <body className="antialiased">
        <main>{children}</main>
        {VERCEL_ANALYTICS && <Analytics />}
        {VERCEL_ANALYTICS && <SpeedInsights />}
      </body>
    </html>
  );
}
