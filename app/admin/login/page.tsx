import { authConfigured, getAdmin } from "@/lib/auth";
import { SignInButton } from "@/components/admin/AuthButtons";
import { redirect } from "next/navigation";

export default async function Login({ searchParams }: { searchParams: Promise<{error?: string}> }) {
  if (await getAdmin()) redirect("/admin/okr");
  const { error } = await searchParams;
  return <section className="admin-panel max-w-md mx-auto my-12 space-y-5">
    <p className="admin-muted uppercase tracking-widest">Easton · 私人工作区</p>
    <h1 className="text-2xl font-bold">私人 OKR 登录</h1>
    <p className="admin-muted">请使用已授权的 GitHub 管理员账号登录。</p>
    {error && <p role="alert" className="text-red-500 text-sm">登录未成功，请使用授权的 GitHub 账号。</p>}
    {authConfigured() ? <SignInButton /> : <div className="rounded-lg border border-dashed p-4 admin-muted">私人 OKR 尚未启用或登录配置不完整。</div>}
  </section>;
}
