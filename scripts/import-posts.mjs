import { pathToFileURL } from "node:url";
import { readRepositoryPosts } from "../lib/posts.ts";
import { postHistoryReviews, posts } from "../lib/db/schema.ts";
import { drizzle } from "drizzle-orm/neon-http";
import { neon } from "@neondatabase/serverless";

export async function importRepositoryPosts(db, records) {
  // This table and the first-publication trigger are installed in the same migration.
  const reviews = await db.select().from(postHistoryReviews).orderBy(postHistoryReviews.slug)
    .catch(error => {
      if (error.cause?.code === "42P01" || error.code === "42P01") {
        throw new Error("Apply the CMS database migrations to the import target before importing.", { cause: error });
      }
      throw error;
    });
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
  return { inserted, skipped: records.length - inserted, historyReviewSlugs: reviews.map(row => row.slug) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const apply = process.argv.includes("--apply");
  const records = readRepositoryPosts();
  console.log(JSON.stringify({
    mode: apply ? "apply" : "dry-run",
    total: records.length,
    published: records.filter(post => post.status === "published").length,
    drafts: records.filter(post => post.status === "draft").length,
    slugs: records.map(post => post.slug),
  }, null, 2));
  if (apply) {
    const url = process.env.CMS_IMPORT_DATABASE_URL;
    if (!url) throw new Error("Set CMS_IMPORT_DATABASE_URL explicitly before importing.");
    console.log(JSON.stringify(await importRepositoryPosts(drizzle(neon(url)), records)));
  }
}
