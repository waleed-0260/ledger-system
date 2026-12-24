import type { Metadata } from "next";
import { Inter, Noto_Naskh_Arabic } from "next/font/google";
import Script from "next/script";
import "./globals.css";
import { Providers } from "@/components/providers";
import { AppShell } from "@/components/app-shell";
import { biText } from "@/lib/i18n/bi";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

const notoNaskhArabic = Noto_Naskh_Arabic({
  variable: "--font-urdu",
  subsets: ["arabic"],
});

export const metadata: Metadata = {
  title: {
    default: biText("nav.dashboard"),
    template: "%s | Trader Accounting",
  },
  description: "Bills, trader ledger and cash book for trader accounting",
};

const THEME_INIT = `(function(){try{var t=localStorage.getItem("ta-theme");if(t==="dark"||t==="light"){document.documentElement.classList.toggle("dark",t==="dark");document.documentElement.style.colorScheme=t;}}catch(e){}})();`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang={process.env.NEXT_PUBLIC_LABEL_MODE === "en" ? "en" : "ur"}
      suppressHydrationWarning
      className={`${inter.variable} ${notoNaskhArabic.variable} h-full antialiased`}
    >
      <body className="min-h-full bg-background text-foreground">
        <Script id="theme-init" strategy="beforeInteractive">{THEME_INIT}</Script>
        <Providers>
          <AppShell>{children}</AppShell>
        </Providers>
      </body>
    </html>
  );
}
