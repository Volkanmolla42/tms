import type { Metadata } from "next";

export const SITE_NAME = "TMS İthalat";
export const SITE_TITLE = "TMS İthalat | Türkiye'nin Oto Elektronik Parça Merkezi";
export const SITE_URL = new URL(
  process.env.SITE_URL?.trim() ||
    process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
    "https://tmsithalat.com",
).origin;
export const SITE_DESCRIPTION =
  "ECU (Motor Beyinleri), ABS, Airbag, BCM, BSI, SAM ve binlerce orijinal oto elektronik kontrol modülü. Orijinal, garantili ve aynı gün kargo.";
export const SEO_IMAGE = "/images/hero-ecu-modules.jpg";
export const PRODUCT_IMAGE_PLACEHOLDER = "/images/catalog-ecu-banner.jpg";

export const ORGANIZATION_JSON_LD = {
  "@context": "https://schema.org",
  "@type": "Organization",
  name: SITE_NAME,
  url: SITE_URL,
  logo: absoluteUrl("/images/logo.png"),
};

export const WEBSITE_JSON_LD = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  name: SITE_NAME,
  url: SITE_URL,
  potentialAction: {
    "@type": "SearchAction",
    target: `${SITE_URL}/urunler?q={search_term_string}`,
    "query-input": "required name=search_term_string",
  },
};

export function absoluteUrl(path: string): string {
  return new URL(path.replace(/^\/+/, ""), `${SITE_URL}/`).toString();
}

export function toAbsoluteUrl(value: string): string {
  return /^https?:\/\//i.test(value) ? value : absoluteUrl(value);
}

export function plainText(value: string): string {
  return value
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/(^|\s)#{1,6}\s+/g, " ")
    .replace(/(\*\*|__|~~|`)/g, "")
    .replace(/(^|\s)\*{1,2}([^*\s])/g, "$1$2")
    .replace(/([^*\s])\*{1,2}(\s|$)/g, "$1$2")
    .replace(/\|/g, " ")
    .replace(/\s-{3,}\s/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function metadataDescription(value: string, maxLength = 160): string {
  const text = plainText(value);
  if (text.length <= maxLength) return text;

  const excerpt = text.slice(0, maxLength - 1);
  const lastSpace = excerpt.lastIndexOf(" ");
  return `${excerpt.slice(0, lastSpace > 0 ? lastSpace : excerpt.length).trimEnd()}…`;
}

export function createPageMetadata({
  title,
  description,
  path,
  robots,
}: {
  title: string;
  description: string;
  path: string;
  robots?: Metadata["robots"];
}): Metadata {
  const url = absoluteUrl(path);
  const image = {
    url: SEO_IMAGE,
    width: 1200,
    height: 630,
    alt: `${SITE_NAME} oto elektronik parça kataloğu`,
  };

  return {
    title,
    description,
    alternates: { canonical: path },
    ...(robots ? { robots } : {}),
    openGraph: {
      type: "website",
      locale: "tr_TR",
      siteName: SITE_NAME,
      url,
      title,
      description,
      images: [image],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [SEO_IMAGE],
    },
  };
}

export function serializeJsonLd(value: unknown): string {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}

export function buildBreadcrumbJsonLd(
  items: Array<{ name: string; path: string }>,
) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: absoluteUrl(item.path),
    })),
  };
}
