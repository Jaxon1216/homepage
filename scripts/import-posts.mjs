import { readRepositoryPosts } from "../lib/posts.ts";
import { posts } from "../lib/db/schema.ts";
import { drizzle } from "drizzle-orm/neon-http";
import { neon } from "@neondatabase/serverless";

const apply = process.argv.includes("--apply");
const records = readRepositoryPosts();
console.log(JSON.stringify({
  mode: apply ? "apply" : "dry-run",
  total: records.length,
  published: records.filter((post) => post.status === "published").length,
  drafts: records.filter((post) => post.status === "draft").length,
  slugs: records.map((post) => post.slug),
}, null, 2));

if (apply) {
  const url = process.env.CMS_IMPORT_DATABASE_URL;
  if (!url) throw new Error("Set CMS_IMPORT_DATABASE_URL explicitly before importing.");
  const db = drizzle(neon(url));
  let inserted = 0;
  for (const { slug, status, ...document } of records) {
    const rows = await db.insert(posts).values({
      slug,
      draft: document,
      published: status === "published" ? document : null,
      publishedAt: status === "published" ? new Date() : null,
    }).onConflictDoNothing().returning({ slug: posts.slug });
    inserted += rows.length;
  }
  console.log(JSON.stringify({ inserted, skipped: records.length - inserted }));
}
