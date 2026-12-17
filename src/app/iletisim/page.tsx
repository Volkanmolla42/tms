import type { Metadata } from "next";
import {
  absoluteUrl,
  createPageMetadata,
  serializeJsonLd,
  SITE_NAME,
} from "@/lib/seo";
import { getPublicSiteSettings } from "@/lib/seo-data";
import IletisimClient from "./IletisimClient";

export const metadata: Metadata = createPageMetadata({
  title: "İletişim",
  description:
    "TMS İthalat oto elektronik parça satışı, OEM uyumluluk ve teknik destek için iletişim bilgilerimiz.",
  path: "/iletisim",
});

export default async function IletisimPage() {
  const settings = await getPublicSiteSettings();

  const contactJsonLd = {
    "@context": "https://schema.org",
    "@type": "AutoPartsStore",
    name: SITE_NAME,
    url: absoluteUrl("/iletisim"),
    image: absoluteUrl("/images/logo.png"),
    ...(settings?.phone ? { telephone: settings.phone } : {}),
    ...(settings?.email ? { email: settings.email } : {}),
    ...(settings?.address
      ? {
          address: {
            "@type": "PostalAddress",
            streetAddress: settings.address,
            addressCountry: "TR",
          },
        }
      : {}),
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(contactJsonLd) }}
      />
      <IletisimClient />
    </>
  );
}
