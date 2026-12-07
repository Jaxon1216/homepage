import Link from "next/link";
import { requireAdmin } from "@/lib/auth";

export default async function AdminHome() {
  await requireAdmin();
  return <section className="space-y-5">
    <h1 className="text-3xl font-bold">工作台</h1>
    <div className="grid gap-4 sm:grid-cols-3">
      {[["文章管理","草稿、在线编辑、发布和历史版本","/admin/posts"],["私人 OKR","月度/季度目标、进度和复盘","/admin/okr"],["站点内容","项目、友链与书架","/admin/content"]].map(([name, description, href]) =>
        <Link className="admin-panel space-y-2 hover:border-[var(--accent)]" href={href} key={href}>
          <h2 className="font-semibold text-xl">{name}</h2><p className="admin-muted">{description}</p>
        </Link>
      )}
    </div>
  </section>;
}
