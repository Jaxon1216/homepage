import { requireAdmin } from "@/lib/auth";
import { getAdminPost, listRevisions } from "@/lib/services/admin-posts";
import PostEditor from "@/components/admin/PostEditor";
import { notFound } from "next/navigation";

export default async function EditPost({params}:{params:Promise<{slug:string}>}) {
  await requireAdmin();
  const {slug}=await params;
  const [post,revisions]=await Promise.all([getAdminPost(slug),listRevisions(slug)]);
  if(!post)notFound();
  return <PostEditor key={slug} initial={{...post.draft,slug,version:post.version}} published={!!post.published}
    historyNeedsReview={post.historyNeedsReview} revisions={revisions.map(r=>({id:r.id,date:r.createdAt.toISOString(),title:r.document.title}))} />;
}
