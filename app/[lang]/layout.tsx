import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Archivo, Geist_Mono } from "next/font/google";
import SiteNav from "@/components/site-nav";
import { alternates, isLocale, locales } from "@/lib/i18n";
import "../globals.css";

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

export function generateStaticParams() {
  return locales.map((lang) => ({ lang }));
}

const meta = {
  fr: {
    title: "Alpentic — Sites web express et automatisations à Bourg-Saint-Maurice",
    description:
      "Votre site en ligne en 7 jours, et vos tâches répétitives automatisées. Studio basé à Bourg-Saint-Maurice, pour les entreprises de Savoie.",
    ogTitle: "Alpentic — Votre site, on s'en occupe. Vos tâches, on les automatise.",
    ogDescription: "Sites web express et automatisations. Basé à Bourg-Saint-Maurice.",
    ogLocale: "fr_FR",
  },
  en: {
    title: "Alpentic — Express websites & automation in the French Alps",
    description:
      "Your website live in 7 days, and your repetitive tasks automated. Studio based in Bourg-Saint-Maurice, Savoie, for hotels, chalets, restaurants and local businesses.",
    ogTitle: "Alpentic — Your website, we've got it. Your busywork, we automate it.",
    ogDescription: "Express websites and automation. Based in Bourg-Saint-Maurice, French Alps.",
    ogLocale: "en_GB",
  },
};

export async function generateMetadata({ params }: LayoutProps<"/[lang]">): Promise<Metadata> {
  const { lang } = await params;
  const m = meta[isLocale(lang) ? lang : "fr"];
  return {
    metadataBase: new URL("https://alpentic.com"),
    title: { default: m.title, template: "%s · Alpentic" },
    description: m.description,
    alternates: alternates("/", isLocale(lang) ? lang : "fr"),
    openGraph: {
      title: m.ogTitle,
      description: m.ogDescription,
      url: "https://alpentic.com",
      locale: m.ogLocale,
      alternateLocale: lang === "en" ? ["fr_FR"] : ["en_GB"],
      type: "website",
    },
  };
}

export default async function RootLayout({ children, params }: LayoutProps<"/[lang]">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  return (
    <html lang={lang} style={{ colorScheme: "light" }} className={`${archivo.variable} ${geistMono.variable} antialiased`}>
      <body className="font-sans">
        <SiteNav locale={lang} />
        {children}
        <div className="grain" aria-hidden />
      </body>
    </html>
  );
}
