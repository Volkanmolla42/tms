import "server-only";

import { cache } from "react";
import { unstable_cache } from "next/cache";
import { ConvexHttpClient } from "convex/browser";
import { api } from "../../convex/_generated/api";

function getConvexHttpClient() {
  const convexUrl = process.env.NEXT_PUBLIC_CONVEX_URL;
  return convexUrl ? new ConvexHttpClient(convexUrl) : null;
}

const fetchProductBySlugCached = unstable_cache(
  async (slug: string) => {
    const client = getConvexHttpClient();
    if (!client) return null;
    return client.query(api.products.getBySlug, { slug });
  },
  ["public-product-by-slug"],
  { revalidate: 3600 },
);

export const getPublicProductBySlug = cache(async (slug: string) => {
  return fetchProductBySlugCached(slug);
});

const fetchPublicSiteSettingsCached = unstable_cache(
  async () => {
    const client = getConvexHttpClient();
    if (!client) return null;
    return client.query(api.siteSettings.get, {});
  },
  ["public-site-settings"],
  { revalidate: 3600 },
);

export const getPublicSiteSettings = cache(async () => {
  return fetchPublicSiteSettingsCached();
});
