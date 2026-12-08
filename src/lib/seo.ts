export const SITE_NAME = "TMS İthalat";
export const SITE_URL = new URL(
  process.env.SITE_URL?.trim() ||
    process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
    "https://tmsithalat.com",
).origin;
export const PRODUCT_IMAGE_PLACEHOLDER = "/images/catalog-ecu-banner.jpg";

export function absoluteUrl(path: string): string {
  return new URL(path.replace(/^\/+/, ""), `${SITE_URL}/`).toString();
}

export function plainText(value: string): string {
  return value
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;|&#160;/gi, " ")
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

export function serializeJsonLd(value: unknown): string {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}
