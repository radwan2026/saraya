import "@fontsource-variable/alexandria/index.css";
import "@fontsource/ibm-plex-sans-arabic/400.css";
import "@fontsource/ibm-plex-sans-arabic/500.css";
import "@fontsource/ibm-plex-sans-arabic/600.css";
import "@fontsource/ibm-plex-sans-arabic/700.css";
import type { Metadata, Viewport } from "next";
import { AppProvider, Footer, Header, TabBar } from "@/components/app";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.SITE_URL ?? "http://localhost:3000"),
  title: { default: "اكشفلي: افهم عطل سيارتك والق القطعة المناسبة", template: "%s | اكشفلي" },
  description: "منصة ليبية تساعدك على فهم أعراض سيارتك بالصوت أو الصورة أو الوصف أو رمز العطل، ثم توصلك إلى القطع والورش في مدينتك.",
  applicationName: "اكشفلي",
  icons: { icon: "/icon.svg", apple: "/apple-touch-icon.png" },
  appleWebApp: { capable: true, title: "اكشفلي" },
};
export const viewport: Viewport = { themeColor: "#001c37", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl">
      <body>
        <AppProvider>
          <Header />
          <main id="main">{children}</main>
          <Footer />
          <TabBar />
        </AppProvider>
      </body>
    </html>
  );
}
