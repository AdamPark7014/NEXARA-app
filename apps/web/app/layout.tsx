import "./globals.scss";
import "./utilities.scss";
import "./ecosystem.scss";
import "./ui-tokens.scss";
import "./ui-firma.scss";
import "./ui-v2.scss";
// Reglas de documento del sitio público, limitadas a `[data-sitio]`: desde aquí también llegan al 404 raíz.
import "@/components/sitio/sitio-documento.css";
import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";

// Tipografía en el repo (21-11): next/font/google truena a veces en el build de producción cuando Google
// devuelve URLs sin extensión ("Cannot read properties of null (reading '1')"). Mismas familias,
// archivos variables (latín) de Fontsource, licencia OFL en `app/fonts/`.
import ClientLayout from "./ClientLayout";
import Providers from "./providers";
import GoogleAnalytics from "@/components/GoogleAnalytics";
import {
  NEXARA_APPLE_TOUCH,
  NEXARA_DIRECCION_POSTAL,
  NEXARA_FAVICON_192,
  NEXARA_FAVICON_48,
  NEXARA_FAVICON_512,
  NEXARA_FAVICON_ICO,
  NEXARA_LOGO_LOCKUP,
  NEXARA_GEO,
  NEXARA_MAPS_PERFIL,
  NEXARA_PERFILES_OFICIALES,
  sucursalLista,
  sucursalSchema,
} from "@/lib/brand";

const spaceGrotesk = localFont({
  src: "./fonts/space-grotesk-var-latin.woff2",
  weight: "300 700",
  display: "swap",
  variable: "--nx-font-display",
  preload: false,
});

// Fallback estable para UI: Inter como variable de UI (en lugar de Inter Tight)
const interTight = localFont({
  src: "./fonts/inter-var-latin.woff2",
  weight: "100 900",
  display: "swap",
  variable: "--nx-font-ui",
  preload: false,
});

// Ninguna fuente lleva preload: dos instancias de la misma familia generan archivos distintos y el navegador bajaba
// el precargado y además el que gana en la hoja de estilos (205 KB en la portada, 90 KB sin los avisos).
// Paneles (ERP y demás): Inter a 14 px.
const inter = localFont({
  src: "./fonts/inter-var-latin.woff2",
  weight: "100 900",
  display: "swap",
  variable: "--nx-font-app",
  preload: false,
});

// Paneles: títulos y cifras en Inter Tight, la letra de exhibición del sitio público (28-10).
const display = localFont({
  src: "./fonts/inter-tight-var-latin.woff2",
  weight: "100 900",
  display: "swap",
  variable: "--ui-font-display-face",
  preload: false,
});

// Body fallback: Inter como cuerpo (variable mantiene nombre de marca)
const manrope = localFont({
  src: "./fonts/inter-var-latin.woff2",
  weight: "100 900",
  display: "swap",
  variable: "--nx-font-body",
  preload: false,
});

// Serif y mono: usarán fallbacks de sistema; no cargamos fuentes extra para robustez de build

// Sans redondeada para headings públicos (look amable) — fallback a Space Grotesk variable
const plusJakarta = localFont({
  src: "./fonts/space-grotesk-var-latin.woff2",
  weight: "300 700",
  display: "swap",
  variable: "--nx-font-rounded",
  preload: false,
});

const siteUrl = (process.env.NEXT_PUBLIC_BASE_URL || "https://www.nexara.com.mx").replace(/\/+$/, "");
const gaId = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID || "";
const googleSiteVerification = process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION?.trim() || "";
const bingSiteVerification = process.env.NEXT_PUBLIC_BING_SITE_VERIFICATION?.trim() || "";
const defaultOgImage = "/opengraph-image";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "NEXARA | CCTV, redes y soporte TI en México",
    template: "%s | NEXARA",
  },
  description:
    "Integramos CCTV, redes Wi‑Fi, cómputo y soporte TI para empresas. Una sola firma: diseño, instalación y operación en Puebla, CDMX y cobertura nacional.",
  authors: [{ name: "NEXARA", url: siteUrl }],
  creator: "NEXARA",
  publisher: "NEXARA",
  applicationName: "NEXARA",
  alternates: {
    types: {
      "application/rss+xml": `${siteUrl}/feed.xml`,
    },
  },
  icons: {
    icon: [
      // Prefer PNG (transparent) over ICO so tabs don't show a black square
      { url: NEXARA_FAVICON_48, sizes: "48x48", type: "image/png" },
      { url: NEXARA_FAVICON_192, sizes: "192x192", type: "image/png" },
      { url: NEXARA_FAVICON_512, sizes: "512x512", type: "image/png" },
      { url: NEXARA_FAVICON_ICO, sizes: "48x48" },
      { url: "/favicon.ico", sizes: "48x48" },
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
    ],
    shortcut: NEXARA_FAVICON_48,
    apple: [{ url: NEXARA_APPLE_TOUCH, sizes: "180x180", type: "image/png" }],
  },
  openGraph: {
    type: "website",
    locale: "es_MX",
    url: siteUrl,
    siteName: "NEXARA",
    title: "NEXARA | CCTV, redes y soporte TI en México",
    description:
      "CCTV, redes Wi‑Fi, cómputo y soporte TI con una sola firma responsable. Puebla · CDMX · cobertura nacional.",
    images: [
      {
        url: defaultOgImage,
        width: 1200,
        height: 630,
        alt: "NEXARA",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "NEXARA | CCTV, redes y soporte TI en México",
    description:
      "CCTV, redes Wi‑Fi, cómputo y soporte TI con una sola firma responsable. Puebla · CDMX · cobertura nacional.",
    images: [defaultOgImage],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
      "max-video-preview": -1,
    },
  },
  category: "technology",
  ...(googleSiteVerification || bingSiteVerification
    ? {
        verification: {
          ...(googleSiteVerification ? { google: googleSiteVerification } : {}),
          ...(bingSiteVerification
            ? { other: { "msvalidate.01": bingSiteVerification } }
            : {}),
        },
      }
    : {}),
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#2563EB",
};


/**
 * Solo variantes del nombre de NEXARA. Zynora Tek es otra empresa con su propio Perfil de Google en la misma dirección:
 * mezclar sus nombres aquí hacía que Google las leyera como un mismo negocio.
 */
const NOMBRES_ALTERNOS = ["Nexara"];

/** El mismo correo que muestran Contacto, el pie y los avisos legales (antes salía de una variable con `ventas@`). */
const CORREO_PUBLICO = "gerencia@nexara.com.mx";

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const organizationJson = {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: "NEXARA",
    legalName: "New Engineering Expertise and Resource Advancement S.A. de C.V.",
    alternateName: NOMBRES_ALTERNOS,
    url: siteUrl,
    logo: `${siteUrl}${NEXARA_LOGO_LOCKUP}`,
    image: `${siteUrl}${NEXARA_LOGO_LOCKUP}`,
    description:
      "NEXARA integra CCTV, redes Wi‑Fi, cómputo y soporte TI para empresas en México.",
    contactPoint: {
      "@type": "ContactPoint",
      contactType: "customer service",
      telephone: "+52 222 696 0350",
      email: CORREO_PUBLICO,
      areaServed: "MX",
      availableLanguage: "Spanish",
    },
    areaServed: { "@type": "Country", name: "Mexico" },
    sameAs: [...NEXARA_PERFILES_OFICIALES],
  };

  const sucursalCdmx = sucursalLista();
  const localBusinessJson = {
    "@context": "https://schema.org",
    "@type": "ProfessionalService",
    "@id": `${siteUrl}/#negocio`,
    name: "NEXARA",
    alternateName: NOMBRES_ALTERNOS,
    description:
      "CCTV, redes Wi‑Fi, cómputo y soporte TI para empresas en Puebla, CDMX y cobertura nacional.",
    url: siteUrl,
    image: `${siteUrl}${NEXARA_LOGO_LOCKUP}`,
    logo: `${siteUrl}${NEXARA_LOGO_LOCKUP}`,
    telephone: "+52 222 696 0350",
    email: CORREO_PUBLICO,
    address: NEXARA_DIRECCION_POSTAL,
    hasMap: NEXARA_MAPS_PERFIL,
    geo: NEXARA_GEO,
    sameAs: [...NEXARA_PERFILES_OFICIALES],
    openingHoursSpecification: {
      "@type": "OpeningHoursSpecification",
      dayOfWeek: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"],
      opens: "09:00",
      closes: "18:00",
    },
    areaServed: ["Puebla", "Ciudad de México", "México"],
    // La sucursal de la CDMX, solo con su dirección completa (lib/brand.ts).
    ...(sucursalCdmx ? { department: [sucursalSchema(sucursalCdmx, siteUrl)] } : {}),
    priceRange: "$$",
    hasOfferCatalog: {
      "@type": "OfferCatalog",
      name: "Servicios NEXARA",
      itemListElement: [
        { "@type": "Offer", itemOffered: { "@type": "Service", name: "Cámaras CCTV e IP" } },
        { "@type": "Offer", itemOffered: { "@type": "Service", name: "Equipo de cómputo" } },
        { "@type": "Offer", itemOffered: { "@type": "Service", name: "Redes y Wi‑Fi empresarial" } },
        { "@type": "Offer", itemOffered: { "@type": "Service", name: "Soporte TI para PyMEs" } },
        { "@type": "Offer", itemOffered: { "@type": "Service", name: "Infraestructura TI" } },
        { "@type": "Offer", itemOffered: { "@type": "Service", name: "Mesa de ayuda TI" } },
      ],
    },
  };

  const websiteJson = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: "NEXARA",
    alternateName: NOMBRES_ALTERNOS,
    url: siteUrl,
    inLanguage: "es-MX",
    publisher: { "@type": "Organization", name: "NEXARA", url: siteUrl },
    potentialAction: {
      "@type": "SearchAction",
      target: {
        "@type": "EntryPoint",
        urlTemplate: `${siteUrl}/blog?q={search_term_string}`,
      },
      "query-input": "required name=search_term_string",
    },
  };

  return (
    <html
      lang="es-MX"
      suppressHydrationWarning
      className={`${spaceGrotesk.variable} ${inter.variable} ${interTight.variable} ${manrope.variable} ${plusJakarta.variable} ${display.variable}`}
    >
      <body suppressHydrationWarning>
        {/* Tema del sitio público antes del primer pintado: claro, salvo que la persona haya elegido oscuro. */}
        <script
          dangerouslySetInnerHTML={{
            __html:
              "(function(){try{var s=localStorage.getItem('nexara:public-theme');document.documentElement.setAttribute('data-public-theme',s==='dark'?'dark':'light');}catch(e){document.documentElement.setAttribute('data-public-theme','light');}})();",
          }}
        />
        {/* Organization structured data */}
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(organizationJson) }}
        />
        {/* ProfessionalService structured data (sin geo/mapa en SERP) */}
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(localBusinessJson) }}
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(websiteJson) }}
        />

        <Providers>
          <ClientLayout>
            {children}
          </ClientLayout>
        </Providers>

        {/* GA4 solo tras consentimiento de analítica (CookieConsentBanner). */}
        {gaId ? <GoogleAnalytics measurementId={gaId} /> : null}
      </body>
    </html>
  );
}
