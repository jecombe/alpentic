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
    title: "Alpentic — Sites web express et automatisations",
    description:
      "Votre site en ligne en 7 jours, et vos tâches répétitives automatisées. Studio basé en Savoie, disponible à distance pour les entreprises en France et à l'étranger.",
    ogTitle: "Alpentic — Votre site, on s'en occupe. Vos tâches, on les automatise.",
    ogDescription: "Sites web express et automatisations. Basé en Savoie, disponible à distance.",
    ogLocale: "fr_FR",
  },
  en: {
    title: "Alpentic — Express websites & automation",
    description:
      "Your website live in 7 days, and your repetitive tasks automated. Studio based in Savoie, France, working remotely with businesses anywhere.",
    ogTitle: "Alpentic — Your website, we've got it. Your busywork, we automate it.",
    ogDescription: "Express websites and automation. Based in Savoie, France, available remotely.",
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
