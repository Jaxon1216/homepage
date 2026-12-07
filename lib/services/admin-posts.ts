import "server-only";
import { and, desc, eq, sql, isNull, notExists } from "drizzle-orm";
import { getDb } from "../db";
import { posts, postRevisions, type PostDocument } from "../db/schema";
import { postInput } from "../validations/posts";
import matter from "gray-matter";
import { publishPostQuery } from "../cms/post-queries";

export async function listAdminPosts() {
  return getDb().select().from(posts).orderBy(desc(posts.updatedAt));
}
export async function getAdminPost(slug: string) {
  const [row] = await getDb().select().from(posts).where(eq(posts.slug, slug)).limit(1);
  return row ?? null;
}
export async function listRevisions(slug: string) {
  return getDb().select().from(postRevisions).where(eq(postRevisions.slug, slug)).orderBy(desc(postRevisions.createdAt)).limit(30);
}

export async function writePost(input: unknown, publish: boolean) {
  const { slug, version, ...document } = postInput.parse(input);
  const db = getDb();
  const now = new Date();
  if (version === 0) {
    // A new post is created as draft. Publishing is a separate explicit action.
    if (publish) return { ok: false as const, message: "请先保存新文章草稿。" };
    const [row] = await db.insert(posts).values({ slug, draft: document, updatedAt: now })
      .onConflictDoNothing().returning({ version: posts.version });
    return row ? { ok: true as const, version: row.version } : { ok: false as const, message: "该 slug 已存在。" };
  }
  if (publish) {
    // One statement: optimistic version check, snapshot publication and revision are atomic.
    const result = await db.execute(publishPostQuery(slug, version, document, now));
    return result.rows.length ? { ok: true as const, version: version + 1 } : { ok: false as const, message: "文章已在其他设备更新，请刷新后重试。" };
  }
  const [row] = await db.update(posts).set({ draft: document, updatedAt: now, version: sql`${posts.version} + 1` })
    .where(and(eq(posts.slug, slug), eq(posts.version, version))).returning({ version: posts.version });
  return row ? { ok: true as const, version: row.version } : { ok: false as const, message: "文章已在其他设备更新，请刷新后重试。" };
}
export async function withdrawPost(slug: string, version: number) {
  const [row] = await getDb().update(posts).set({ published: null, publishedAt: null, updatedAt: new Date(), version: sql`${posts.version} + 1` })
    .where(and(eq(posts.slug, slug), eq(posts.version, version))).returning({ version: posts.version });
  return row?.version ?? null;
}
export async function restoreRevision(slug: string, revisionId: string, version: number) {
  const [revision] = await getDb().select().from(postRevisions).where(and(eq(postRevisions.slug, slug), eq(postRevisions.id, revisionId))).limit(1);
  if (!revision) return null;
  const [row] = await getDb().update(posts).set({ draft: revision.document, version: sql`${posts.version} + 1`, updatedAt: new Date() })
    .where(and(eq(posts.slug, slug), eq(posts.version, version))).returning({ version: posts.version });
  return row?.version ?? null;
}
export function documentToMarkdown(document: PostDocument, status: "draft" | "published") {
  const { content, ...meta } = document;
  return matter.stringify(content, { ...meta, status });
}

/** Only a never-published draft without history may be hard deleted. */
export async function deleteUnpublishedDraft(slug: string, version: number) {
  const db = getDb();
  const [row] = await db.delete(posts).where(and(eq(posts.slug, slug), eq(posts.version, version),
    isNull(posts.published), notExists(db.select({id:postRevisions.id}).from(postRevisions).where(eq(postRevisions.slug, posts.slug)))))
    .returning({slug:posts.slug});
  return Boolean(row);
}
