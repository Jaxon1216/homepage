import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { SignOutButton } from "@/components/admin/AuthButtons";

export default async function ProtectedLayout({ children }: { children: React.ReactNode }) {
  const admin = await requireAdmin();
  return <div className="space-y-6">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <Link href="/admin/okr" className="text-xl font-bold">私人 OKR</Link>
      <div className="flex items-center gap-3"><span className="admin-muted">{admin.name}</span><SignOutButton /></div>
    </header>
    {children}
  </div>;
}
