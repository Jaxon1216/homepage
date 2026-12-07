import { requireAdmin } from "@/lib/auth";
import { getAdminPost } from "@/lib/services/admin-posts";
import { Markdown } from "@/components/markdown/Markdown";
import { notFound } from "next/navigation";
import Link from "next/link";

export default async function Preview({params}:{params:Promise<{slug:string}>}){
  await requireAdmin();
  const {slug}=await params;
  const post=await getAdminPost(slug);
  if(!post)notFound();
  return <section className="space-y-5"><Link className="admin-muted" href={"/admin/posts/"+encodeURIComponent(slug)}>← 返回编辑器</Link><p className="admin-muted">私人草稿预览 · 未自动发布</p><h1 className="text-3xl font-bold">{post.draft.title}</h1><article className="prose blog-reading-prose max-w-none"><Markdown source={post.draft.content} safe /></article></section>;
}
