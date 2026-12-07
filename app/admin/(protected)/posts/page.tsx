import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { listAdminPosts } from "@/lib/services/admin-posts";
import { ImportPosts } from "@/components/admin/ImportPosts";

export default async function AdminPosts() {
  await requireAdmin();
  const rows = await listAdminPosts();
  return <div className="space-y-5">
    <div className="flex flex-wrap justify-between gap-3 items-center"><h1 className="text-2xl font-bold">文章管理 <span className="admin-muted">{rows.length} 篇</span></h1><div className="flex gap-2 flex-wrap"><a className="admin-secondary" href="/api/admin/posts/export">导出 Markdown ZIP</a><Link className="admin-primary" href="/admin/posts/new">+ 新建文章</Link></div></div>
    <ImportPosts />
    {rows.length===0&&<p className="admin-muted">暂无文章，可以新建或导入 Markdown。</p>}
    <div className="grid gap-3">
      {rows.map(row=><Link href={"/admin/posts/" + encodeURIComponent(row.slug)} className="admin-panel flex flex-wrap justify-between items-center gap-2" key={row.slug}>
        <div className="min-w-0"><h2 className="font-semibold break-words">{row.draft.title}</h2><p className="admin-muted break-all">{row.slug} · {row.updatedAt.toISOString().slice(0,10)}</p></div>
        <span className="text-sm rounded-full px-3 py-1 border">{row.published ? (JSON.stringify(row.published) === JSON.stringify(row.draft) ? "已发布" : "已发布／有修改") : "草稿"}</span>
      </Link>)}
    </div>
  </div>;
}
