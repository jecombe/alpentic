import type { Metadata } from "next";
import { Archivo, Geist_Mono } from "next/font/google";
import SiteNav from "@/components/site-nav";
import "./globals.css";

// Une seule famille variable : la largeur (wdth) sert de voix aux titres
const archivo = Archivo({
  variable: "--font-archivo",
  subsets: ["latin"],
  axes: ["wdth"],
  style: ["normal", "italic"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  metadataBase: new URL("https://alpentic.com"),
  title: {
    default: "Alpentic — Sites web, agents IA & automatisation à Bourg-Saint-Maurice",
    template: "%s · Alpentic",
  },
  description:
    "Studio basé à Bourg-Saint-Maurice : création de sites web, intégration de l'IA et automatisation pour les entreprises de Savoie.",
  openGraph: {
    title: "Alpentic — Sites web, agents IA & automatisation",
    description: "Sites web, intégration IA et automatisations. Basé à Bourg-Saint-Maurice.",
    url: "https://alpentic.com",
    locale: "fr_FR",
    type: "website",
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="fr" style={{ colorScheme: "light" }} className={`${archivo.variable} ${geistMono.variable} antialiased`}>
      <body className="font-sans">
        <SiteNav />
        {children}
        <div className="grain" aria-hidden />
      </body>
    </html>
  );
}
