import type { Metadata, Viewport } from "next";
import "@fontsource/ibm-plex-sans-arabic/400.css";
import "@fontsource/ibm-plex-sans-arabic/500.css";
import "@fontsource/ibm-plex-sans-arabic/600.css";
import "@fontsource/ibm-plex-sans-arabic/700.css";
import "./globals.css";
import { Header } from "@/components/shell/Header";
import { Footer } from "@/components/shell/Footer";
import { MobileNav } from "@/components/shell/MobileNav";
import { Flash } from "@/components/ui/client";
import { Realtime } from "@/components/shell/Realtime";
import { Analytics } from "@/components/shell/Analytics";
import { getActor } from "@/server/auth/session";
import { guest } from "@/server/db";
import { getSettings } from "@/server/services/settings";

export const metadata: Metadata = {
  title: { default: "عكاظ | OKAZ — منصة التبادل والمقايضة في ليبيا", template: "%s | عكاظ OKAZ" },
  description: "عكاظ منصة ليبية للتبادل والمقايضة: اعرض ما تملكه، اكتشف ما تحتاجه، وتبادل بثقة. ما تملكه… قد يكون ما يحتاجه غيرك.",
  applicationName: "عكاظ OKAZ",
  manifest: "/manifest.webmanifest",
  icons: { icon: [{ url: "/icons/favicon-64.png", type: "image/png" }], apple: "/icons/apple-touch-icon.png" },
  appleWebApp: { capable: true, title: "عكاظ", statusBarStyle: "default" },
};
export const viewport: Viewport = { themeColor: "#064B35", width: "device-width", initialScale: 1 };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const actor = await getActor();
  const settings = await guest((q) => getSettings(q));
  return (
    <html lang="ar" dir="rtl">
      <body className="min-h-screen font-sans">
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:start-3 focus:top-3 focus:z-[70] focus:rounded-lg focus:bg-white focus:px-3 focus:py-2">تخطَّ إلى المحتوى</a>
        {settings.maintenance_banner && <div className="bg-gold px-4 py-2 text-center text-sm font-semibold text-emerald-deep">{settings.maintenance_banner}</div>}
        <Header />
        <main id="main" className="pb-safe">{children}</main>
        <Footer />
        <MobileNav signedIn={!!actor} />
        <Flash />
        {actor && <Realtime />}
        <Analytics />
        <script dangerouslySetInnerHTML={{ __html: `if('serviceWorker' in navigator){window.addEventListener('load',()=>navigator.serviceWorker.register('/sw.js').catch(()=>{}))}` }} />
      </body>
    </html>
  );
}
