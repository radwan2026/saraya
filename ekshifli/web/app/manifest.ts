import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "اكشفلي", short_name: "اكشفلي", description: "افهم عطل سيارتك والق القطعة المناسبة", lang: "ar", dir: "rtl",
    start_url: "/", display: "standalone", background_color: "#ffffff", theme_color: "#001c37",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [{ name: "اكشف على سيارتك", url: "/diagnose" }, { name: "قطع الغيار", url: "/parts" }],
  };
}
