import type { Metadata } from "next";
import { Fraunces, Geist, Red_Hat_Mono, Space_Grotesk } from "next/font/google";
import { ClerkProvider } from "@clerk/nextjs";
import { AFTER_SIGN_IN_URL, SIGN_IN_URL } from "@/lib/auth-urls";
import "./globals.css";

// Matches the source's own --bios-font-sans stack.
const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

// Matches the source's own --bios-font-mono stack.
const redHatMono = Red_Hat_Mono({
  variable: "--font-red-hat-mono",
  subsets: ["latin"],
});

// Stand-in for twkEverett (commercial, no license) — the source's own
// --bios-font-display stack already falls back to Geist when Everett isn't
// available, so a free substitute is consistent with its own design intent.
const spaceGrotesk = Space_Grotesk({
  variable: "--font-space-grotesk",
  subsets: ["latin"],
});

// HOUSE wordmark face.
const fraunces = Fraunces({
  variable: "--font-fraunces",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "HOUSE · Design new medicines from a prompt",
  description:
    "HOUSE reads the literature, designs the binder, and builds it in the lab.",
};

// The design's root layout, wrapped in ClerkProvider (the backend's auth).
export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <ClerkProvider
      appearance={{ cssLayerName: "clerk" }}
      signInUrl={SIGN_IN_URL}
      signUpUrl={SIGN_IN_URL}
      signInFallbackRedirectUrl={AFTER_SIGN_IN_URL}
      signUpFallbackRedirectUrl={AFTER_SIGN_IN_URL}
    >
      <html
        lang="en"
        className={`${geistSans.variable} ${redHatMono.variable} ${spaceGrotesk.variable} ${fraunces.variable} h-full antialiased`}
      >
        <body className="min-h-full flex flex-col">{children}</body>
      </html>
    </ClerkProvider>
  );
}
