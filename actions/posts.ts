"use server";

import { updateTag, revalidatePath } from "next/cache";
import { z } from "zod";
import { getAdmin } from "@/lib/auth";
import { writePost, withdrawPost, restoreRevision, deleteUnpublishedDraft } from "@/lib/services/admin-posts";
import { postInput, postSlug } from "@/lib/validations/posts";

function refreshPublic(slug: string) {
  updateTag("posts");
  updateTag("post-" + slug);
  revalidatePath("/blog");
  revalidatePath("/blog/" + slug);
  revalidatePath("/", "layout");
}
function refreshAdmin(slug: string) {
  revalidatePath("/admin/posts");
  revalidatePath("/admin/posts/" + slug);
}
export async function savePost(input: unknown, publish = false) {
  if (!(await getAdmin())) return { ok: false as const, message: "请重新登录。" };
  const parsed = postInput.safeParse(input);
  if (!parsed.success) return { ok: false as const, message: parsed.error.issues[0].message };
  try {
    const result = await writePost(parsed.data, publish === true);
    if (!result.ok) return result;
    if (publish) refreshPublic(parsed.data.slug);
    refreshAdmin(parsed.data.slug);
    return { ...result, message: publish ? "已发布。" : "草稿已保存。" };
  } catch { return { ok: false as const, message: "保存失败，请检查数据库连接或刷新后重试。" }; }
}
const versionedSlug = z.object({ slug: postSlug, version: z.number().int().positive() });
export async function unpublishPost(input: unknown) {
  if (!(await getAdmin())) return { ok: false as const, message: "请重新登录。" };
  const parsed = versionedSlug.safeParse(input);
  if (!parsed.success) return { ok: false as const, message: "无效参数。" };
  try {
    const version = await withdrawPost(parsed.data.slug, parsed.data.version);
    if (!version) return { ok: false as const, message: "文章已更新，请刷新后重试。" };
    refreshPublic(parsed.data.slug); refreshAdmin(parsed.data.slug);
    return { ok: true as const, version, message: "已撤回，草稿仍保留。" };
  } catch { return { ok: false as const, message: "撤回失败。" }; }
}
export async function restorePostRevision(input: unknown) {
  if (!(await getAdmin())) return { ok: false as const, message: "请重新登录。" };
  const parsed = versionedSlug.extend({ revisionId: z.uuid() }).safeParse(input);
  if (!parsed.success) return { ok: false as const, message: "无效参数。" };
  try {
    const version = await restoreRevision(parsed.data.slug, parsed.data.revisionId, parsed.data.version);
    if (!version) return { ok: false as const, message: "版本不存在或文章已更新。" };
    refreshAdmin(parsed.data.slug);
    return { ok: true as const, version, message: "历史版本已恢复到草稿，不影响公开文章。" };
  } catch { return { ok: false as const, message: "恢复失败。" }; }
}

export async function deleteDraft(input: unknown) {
  if (!(await getAdmin())) return { ok: false as const, message: "请重新登录。" };
  const parsed = versionedSlug.safeParse(input);
  if (!parsed.success) return { ok: false as const, message: "无效参数。" };
  try {
    if (!(await deleteUnpublishedDraft(parsed.data.slug, parsed.data.version))) return { ok:false as const, message:"草稿已变化或存在发布历史，不允许直接删除。" };
    refreshAdmin(parsed.data.slug);
    return { ok:true as const, message:"已删除未发布草稿。" };
  } catch { return { ok:false as const, message:"删除失败。" }; }
}
