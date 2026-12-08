import type { Metadata } from "next";
import "./admin.css";

export const metadata: Metadata = {
  title: "私人 OKR",
  robots: { index: false, follow: false, nocache: true },
};
export const dynamic = "force-dynamic";
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <div className="admin-shell max-w-6xl mx-auto px-4 py-8 sm:py-12">{children}</div>;
}
