import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import { Suspense } from "react";
import ConsentAnalytics from "@/components/ConsentAnalytics";
import CookieConsentBanner from "@/components/CookieConsentBanner";
import CookieConsentBoot from "@/components/CookieConsentBoot";
import MarketingScripts from "@/components/MarketingScripts";
import Providers from "@/components/Providers";
import RouteThemeMarker from "@/components/RouteThemeMarker";
import StructuredData from "@/components/StructuredData";
import ScrollToTop from "@/components/ScrollToTop";
import VisitorTelemetry from "@/components/VisitorTelemetry";
import { getFooterSocialLinks, LEGAL_SUPPORT_EMAIL } from "@/lib/legal";
import { SITE_DESCRIPTION, SITE_NAME, SITE_URL, absoluteUrl } from "@/lib/site";
import { TOWNSHIP_CATEGORIES } from "@/lib/categories";
import "./globals.css";
import "./dashboard.css";

const inter = Inter({ subsets: ["latin"], display: "swap", variable: "--font-inter" });

const googleVerification = process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION?.trim();
const bingVerification = process.env.NEXT_PUBLIC_BING_SITE_VERIFICATION?.trim();
const facebookDomainVerification = process.env.NEXT_PUBLIC_FACEBOOK_DOMAIN_VERIFICATION?.trim();

const otherVerification: Record<string, string> = {};
if (bingVerification) otherVerification["msvalidate.01"] = bingVerification;
if (facebookDomainVerification) {
  otherVerification["facebook-domain-verification"] = facebookDomainVerification;
}

export const metadata: Metadata = {
  title: {
    default: `${SITE_NAME} | Siyashesha`,
    template: `%s | ${SITE_NAME}`,
  },
  description: SITE_DESCRIPTION,
  authors: [{ name: SITE_NAME, url: SITE_URL }],
  creator: SITE_NAME,
  publisher: SITE_NAME,
  manifest: "/manifest.webmanifest",
  formatDetection: { email: false, address: false, telephone: false },
  appleWebApp: { capable: true, title: SITE_NAME, statusBarStyle: "black-translucent" },
  keywords: [
    "Lethela",
    "township delivery app",
    "township delivery South Africa",
    "kasi food delivery",
    "kasi delivery app",
    "township food delivery",
    "township grocery delivery",
    "spaza shop delivery",
    "kota delivery",
    "kota near me",
    "mogodu near me",
    "magwinya near me",
    "vetkoek delivery",
    "shisa nyama delivery",
    "chicken and chips delivery",
    "food delivery Midrand",
    "Klipfontein View delivery",
    "grocery delivery near me",
    "sell food online South Africa",
    "take my spaza shop online",
    "delivery rider jobs South Africa",
    "become a delivery driver South Africa",
  ],
  applicationName: SITE_NAME,
  metadataBase: new URL(SITE_URL),
  verification: {
    google: googleVerification || undefined,
    other: Object.keys(otherVerification).length > 0 ? otherVerification : undefined,
  },
  icons: {
    icon: [{ url: "/lethelaicon.svg?v=official-20260904", type: "image/svg+xml", sizes: "any" }],
    apple: [{ url: "/apple-icon", type: "image/png", sizes: "180x180" }],
    shortcut: "/lethelaicon.svg?v=official-20260904",
  },
  referrer: "origin-when-cross-origin",
  openGraph: {
    type: "website",
    locale: "en_ZA",
    url: SITE_URL,
    siteName: SITE_NAME,
    title: `${SITE_NAME} | Siyashesha`,
    description: SITE_DESCRIPTION,
  },
  twitter: {
    card: "summary_large_image",
    title: `${SITE_NAME} | Siyashesha`,
    description: SITE_DESCRIPTION,
  },
  category: "Food delivery",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#080B27",
};

// Lethela operates in one area today. Structured data names that area instead of the whole
// country so search and AI answers do not present Lethela as a national service.
const servicePlace = {
  "@type": "Place",
  name: "Klipfontein View, Midrand",
  address: {
    "@type": "PostalAddress",
    addressLocality: "Midrand",
    addressRegion: "Gauteng",
    addressCountry: "ZA",
  },
};

// The official Facebook page is listed even when the footer link is not configured.
const OFFICIAL_FACEBOOK_URL = "https://www.facebook.com/lethelashop";
const organizationSameAs = Array.from(
  new Set([OFFICIAL_FACEBOOK_URL, ...getFooterSocialLinks().map((item) => item.href)]),
);

const globalSchema = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": `${SITE_URL}/#organization`,
      name: SITE_NAME,
      legalName: process.env.NEXT_PUBLIC_LEGAL_ENTITY_NAME?.trim() || SITE_NAME,
      url: SITE_URL,
      alternateName: "Lethela Siyashesha",
      slogan: "Siyashesha",
      knowsAbout: [
        "Township food delivery",
        "Kota",
        "Spaza shops",
        "Grocery delivery",
        "Local delivery riders",
      ],
      description: SITE_DESCRIPTION,
      logo: absoluteUrl("/lethelalogo.svg"),
      email: LEGAL_SUPPORT_EMAIL || undefined,
      areaServed: servicePlace,
      knowsLanguage: ["en-ZA", "zu-ZA", "xh-ZA"],
      sameAs: organizationSameAs,
      contactPoint: [
        {
          "@type": "ContactPoint",
          telephone: "+27-72-390-8919",
          contactType: "customer support",
          areaServed: "ZA",
          availableLanguage: ["en", "zu", "xh"],
        },
      ],
    },
    {
      "@type": "WebSite",
      "@id": `${SITE_URL}/#website`,
      url: SITE_URL,
      name: SITE_NAME,
      description: SITE_DESCRIPTION,
      inLanguage: "en-ZA",
      publisher: { "@id": `${SITE_URL}/#organization` },
      potentialAction: {
        "@type": "SearchAction",
        target: `${SITE_URL}/search?q={search_term_string}`,
        "query-input": "required name=search_term_string",
      },
    },
    {
      "@type": "Service",
      "@id": `${SITE_URL}/#service`,
      name: SITE_NAME,
      url: SITE_URL,
      provider: { "@id": `${SITE_URL}/#organization` },
      description: SITE_DESCRIPTION,
      areaServed: servicePlace,
      serviceType: "Food and grocery delivery",
      availableChannel: {
        "@type": "ServiceChannel",
        serviceUrl: SITE_URL,
        availableLanguage: ["English", "isiZulu", "isiXhosa"],
      },
      hasOfferCatalog: {
        "@type": "OfferCatalog",
        name: "Lethela marketplace categories",
        itemListElement: TOWNSHIP_CATEGORIES.map((name) => ({
          "@type": "OfferCatalog",
          name,
        })),
      },
    },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en-ZA"
      data-scroll-behavior="smooth"
      className={inter.variable}
      suppressHydrationWarning
    >
      <head>
        <link
          rel="search"
          type="application/opensearchdescription+xml"
          title={SITE_NAME}
          href="/opensearch.xml"
        />
      </head>
      <body className="min-h-dvh bg-lethela-secondary text-white" suppressHydrationWarning>
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[200] focus:rounded-lg focus:bg-white focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-lethela-secondary focus:shadow-lg"
        >
          Skip to main content
        </a>
        <RouteThemeMarker />
        <StructuredData data={globalSchema} />
        <MarketingScripts />
        <Providers>
          <Suspense fallback={null}>
            <VisitorTelemetry />
          </Suspense>
          <CookieConsentBoot />
          <CookieConsentBanner />
          <div id="main-content" tabIndex={-1} className="outline-none">
            {children}
          </div>
          <ScrollToTop />
        </Providers>
        <ConsentAnalytics />
      </body>
    </html>
  );
}
