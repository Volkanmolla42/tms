import type { Metadata } from "next";
import {
  createPageMetadata,
  serializeJsonLd,
  SITE_DESCRIPTION,
  SITE_TITLE,
  WEBSITE_JSON_LD,
} from "@/lib/seo";
import HomePageClient from "./HomePageClient";

export const metadata: Metadata = {
  ...createPageMetadata({
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    path: "/",
  }),
  title: {
    absolute: SITE_TITLE,
  },
};

export default function HomePage() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(WEBSITE_JSON_LD) }}
      />
      <HomePageClient />
    </>
  );
}
