import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { SignOutButton } from "@/components/admin/AuthButtons";

export default async function ProtectedLayout({ children }: { children: React.ReactNode }) {
  const admin = await requireAdmin();
  return <div className="space-y-6">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div><p className="admin-muted">私人工作区</p><Link href="/admin" className="text-xl font-bold">Easton Admin</Link></div>
      <div className="flex items-center gap-3"><span className="admin-muted">{admin.name}</span><SignOutButton /></div>
    </header>
    <nav className="flex flex-wrap gap-2" aria-label="管理模块">
      <Link className="admin-secondary" href="/admin">概览</Link>
      <Link className="admin-secondary" href="/admin/posts">文章</Link>
      <Link className="admin-secondary" href="/admin/okr">OKR</Link>
      <Link className="admin-secondary" href="/admin/content">站点内容</Link>
    </nav>
    {children}
  </div>;
}
