import type { Metadata, Viewport } from "next";
import "./lib/polyfills";
import "./globals.css";
import { Providers } from "./components/providers";
import { ConsoleFilter } from "./components/console-filter";

// Using system fonts to avoid Turbopack font loading issues
const inter = {
  variable: "--font-inter",
};

const geistMono = {
  variable: "--font-geist-mono",
};

export const metadata: Metadata = {
  title: {
    default: "CredLayer — Solana Wallet Risk Intelligence",
    template: "%s · CredLayer",
  },
  description:
    "CredLayer helps launchpads assess Solana wallet risk, investigate suspicious wallet relationships, and protect token allocations.",
  icons: {
    icon: "/assets/icon.jpeg",
    shortcut: "/assets/icon.jpeg",
    apple: "/assets/icon.jpeg",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0a0a0a",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="bg-background" data-scroll-behavior="smooth" suppressHydrationWarning>
      <body className={`${inter.variable} ${geistMono.variable} antialiased`} suppressHydrationWarning>
        <ConsoleFilter />
        <Providers>
          <div className="min-h-screen bg-transparent text-foreground">
            {children}
          </div>
        </Providers>
      </body>
    </html>
  );
}
