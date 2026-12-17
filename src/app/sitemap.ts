import type { MetadataRoute } from "next";
import { unstable_cache } from "next/cache";
import { ConvexHttpClient } from "convex/browser";
import { api } from "../../convex/_generated/api";
import { absoluteUrl } from "@/lib/seo";

export const revalidate = 86400;

const STATIC_PATHS = [
  "/",
  "/kurumsal",
  "/urunler",
  "/markalar",
  "/iletisim",
];
const SITEMAP_URL_LIMIT = 50_000;
const FALLBACK_PRODUCT_LIMIT = 2_000;

type SitemapProductPage = {
  page: { slug: string; lastModified: number }[];
  continueCursor: string;
  isDone: boolean;
};

type SitemapEntry = {
  url: string;
  lastModified?: number;
};

async function getSitemapEntries(): Promise<SitemapEntry[]> {
  const staticEntries: SitemapEntry[] = STATIC_PATHS.map((path) => ({
    url: absoluteUrl(path),
  }));
  const convexUrl = process.env.NEXT_PUBLIC_CONVEX_URL;

  if (!convexUrl) return staticEntries;

  const client = new ConvexHttpClient(convexUrl);
  const productEntries: { slug: string; lastModified: number }[] = [];
  const productLimit = SITEMAP_URL_LIMIT - staticEntries.length;

  try {
    let cursor: string | null = null;
    let isDone = false;

    while (!isDone && productEntries.length < productLimit) {
      const pageSize = Math.min(1_000, productLimit - productEntries.length);
      const result: SitemapProductPage = await client.query(
        api.products.listPublicSitemapEntries,
        { paginationOpts: { numItems: pageSize, cursor } },
      );

      productEntries.push(
        ...result.page.filter((product) => product.slug.trim().length > 0),
      );
      cursor = result.continueCursor;
      isDone = result.isDone;
    }
  } catch (error) {
    console.warn(
      "listPublicSitemapEntries failed; falling back to listPaginated.",
      error,
    );
    productEntries.length = 0;

    try {
      let cursor: string | null = null;
      let isDone = false;
      const fallbackCap = Math.min(productLimit, FALLBACK_PRODUCT_LIMIT);

      while (!isDone && productEntries.length < fallbackCap) {
        const result: {
          page: { slug: string; updatedAt?: number; createdAt: number }[];
          continueCursor: string;
          isDone: boolean;
        } = await client.query(api.products.listPaginated, {
          paginationOpts: { numItems: 100, cursor },
        });

        for (const product of result.page) {
          if (product.slug.trim().length > 0) {
            productEntries.push({
              slug: product.slug,
              lastModified: product.updatedAt ?? product.createdAt,
            });
          }
        }
        cursor = result.continueCursor;
        isDone = result.isDone;
      }
    } catch (fallbackError) {
      console.error(
        "Could not load product URLs for the sitemap.",
        fallbackError,
      );
    }
  }

  return [
    ...staticEntries,
    ...productEntries.map((product) => ({
      url: absoluteUrl(`/urunler/${product.slug}`),
      lastModified: product.lastModified,
    })),
  ];
}

const getCachedSitemapEntries = unstable_cache(
  getSitemapEntries,
  ["tms-sitemap-entries-v1"],
  { revalidate: 86400 },
);

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const entries = await getCachedSitemapEntries();

  return entries.map(({ url, lastModified }) =>
    lastModified === undefined
      ? { url }
      : { url, lastModified: new Date(lastModified) },
  );
}
