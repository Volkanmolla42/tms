import type { Metadata } from "next";
import { createPageMetadata } from "@/lib/seo";

export const metadata: Metadata = createPageMetadata({
  title: "Araç Markaları",
  description:
    "BMW, Mercedes-Benz, Renault, Volkswagen ve tüm binek ile ticari araç markalarına uyumlu orijinal oto elektronik parçalarını inceleyin.",
  path: "/markalar",
});

export default function MarkalarLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
