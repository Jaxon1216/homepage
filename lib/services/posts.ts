import "server-only";
import { desc, eq, isNotNull } from "drizzle-orm";
import { unstable_cache } from "next/cache";
import { cmsEnabled, getDb } from "../db";
import { posts } from "../db/schema";
import { getAllPosts, getPostBySlug, toPublicPost, POST_TAG_ALLOWLIST } from "../posts";

// Only published snapshots are eligible for the public cache.
const getPublishedPosts = unstable_cache(async () => {
  const rows = await getDb().select({ slug: posts.slug, published: posts.published })
    .from(posts).where(isNotNull(posts.published)).orderBy(desc(posts.publishedAt));
  return rows.flatMap(({ slug, published }) => published
    ? [toPublicPost({ slug, ...published }).meta] : [])
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
}, ["cms-published-posts"], { tags: ["posts"], revalidate: 3600 });

function getPublishedPost(slug: string) {
  return unstable_cache(async () => {
    const [row] = await getDb().select({ slug: posts.slug, published: posts.published })
      .from(posts).where(eq(posts.slug, slug)).limit(1);
    return row?.published ? toPublicPost({ slug: row.slug, ...row.published }) : null;
  }, ["cms-published-post", slug], { tags: ["posts", "post-" + slug], revalidate: 3600 })();
}

export async function listPublicPosts() {
  return cmsEnabled() ? getPublishedPosts() : getAllPosts();
}

export async function readPublicPost(slug: string) {
  return cmsEnabled() ? getPublishedPost(slug) : getPostBySlug(slug);
}

export async function listPublicTags() {
  const used = new Set((await listPublicPosts()).flatMap((post) => post.tags));
  return POST_TAG_ALLOWLIST.filter((tag) => used.has(tag));
}
