import type { Metadata } from "next";
import { createPageMetadata } from "@/lib/seo";

export const metadata: Metadata = createPageMetadata({
  title: "Kurumsal",
  description:
    "TMS İthalat hakkında: 20 yılı aşkın tecrübe ile ECU, ABS, airbag ve oto elektronik kontrol üniteleri tedarik merkezi.",
  path: "/kurumsal",
});

export default function KurumsalLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
