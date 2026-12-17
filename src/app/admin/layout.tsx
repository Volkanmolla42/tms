import type { Metadata } from "next";
import { SITE_NAME } from "@/lib/seo";
import AdminLayoutClient from "./AdminLayoutClient";

export const metadata: Metadata = {
  title: { absolute: `Yönetim Paneli | ${SITE_NAME}` },
  robots: { index: false, follow: false },
};

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <AdminLayoutClient>{children}</AdminLayoutClient>;
}
