import { authConfigured, getAdmin } from "@/lib/auth";
import { SignInButton } from "@/components/admin/AuthButtons";
import { redirect } from "next/navigation";

export default async function Login({ searchParams }: { searchParams: Promise<{error?: string}> }) {
  if (await getAdmin()) redirect("/admin");
  const { error } = await searchParams;
  return <section className="admin-panel max-w-md mx-auto my-12 space-y-5">
    <p className="admin-muted uppercase tracking-widest">Easton · 私人工作区</p>
    <h1 className="text-2xl font-bold">管理员登录</h1>
    <p className="admin-muted">仅允许已配置的 GitHub 管理员账号进入内容管理和私人 OKR。</p>
    {error && <p role="alert" className="text-red-500 text-sm">登录未成功，请使用授权的 GitHub 账号。</p>}
    {authConfigured() ? <SignInButton /> : <div className="rounded-lg border border-dashed p-4 admin-muted">CMS 尚未启用或认证尚未配置。公开博客仍使用原有数据源。</div>}
  </section>;
}
