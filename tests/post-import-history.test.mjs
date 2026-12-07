import assert from "node:assert/strict";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { readMigrationFiles } from "drizzle-orm/migrator";
import { deleteUnpublishedDraftQuery, restoreRevisionQuery, withdrawPostQuery } from "../lib/cms/post-queries.ts";
import { importRepositoryPosts } from "../scripts/import-posts.mjs";

const document = { title: "A post", date: "2026-12-07", tags: ["agent"], description: "", content: "original" };
const publicDocument = { ...document, content: "edited online" };
const privateDocument = { ...document, content: "private draft" };
const publishedAt = "2026-12-01T12:00:00.000Z";
const migrationsFolder = "./drizzle";

// The original importer inserts posts directly and skips conflicting slugs.
function importRow(client, slug, draft, published, version = 1) {
  return client.query(
    `INSERT INTO posts (slug, draft, published, published_at, version)
     VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING RETURNING slug`,
    [slug, draft, published, published ? publishedAt : null, version],
  );
}

async function revisions(client, slug) {
  const { rows } = await client.query("SELECT document, created_at FROM post_revisions WHERE slug = $1", [slug]);
  return rows.map(row => ({ document: row.document, date: row.created_at.toISOString() }));
}

test("first import archives the public copy atomically and repeat imports leave edits intact", async t => {
  const client = new PGlite();
  t.after(() => client.close());
  const db = drizzle(client);
  await migrate(db, { migrationsFolder });

  const records = [{ ...document, slug: "article", status: "published" }];
  const imports = await Promise.all([importRepositoryPosts(db, records), importRepositoryPosts(db, records)]);
  assert.deepEqual(imports.map(result => result.inserted).sort(), [0, 1]);
  const [{ date }] = (await client.query("SELECT published_at AS date FROM posts WHERE slug = 'article'")).rows;
  const originalSnapshot = [{ document, date: date.toISOString() }];
  assert.deepEqual(await revisions(client, "article"), originalSnapshot);
  await client.query("UPDATE posts SET draft = $1, version = 2 WHERE slug = 'article'", [privateDocument]);
  assert.deepEqual((await db.execute(withdrawPostQuery("article", 2))).rows, [{ version: 3 }]);
  assert.deepEqual(await importRepositoryPosts(db, records), { inserted: 0, skipped: 1, historyReviewSlugs: [] });
  assert.deepEqual((await client.query("SELECT draft, published, version FROM posts WHERE slug = 'article'")).rows,
    [{ draft: privateDocument, published: null, version: 3 }]);
  assert.deepEqual(await revisions(client, "article"), originalSnapshot);
  assert.deepEqual((await db.execute(deleteUnpublishedDraftQuery("article", 3))).rows, []);
  const [revision] = (await client.query("SELECT id FROM post_revisions WHERE slug = 'article'")).rows;
  assert.deepEqual((await db.execute(restoreRevisionQuery("article", revision.id, 2))).rows, []);
  assert.deepEqual((await db.execute(restoreRevisionQuery("article", revision.id, 3))).rows, [{ version: 4 }]);
  assert.deepEqual((await client.query("SELECT draft, published FROM posts WHERE slug = 'article'")).rows,
    [{ draft: document, published: null }]);

  await importRepositoryPosts(db, [{ ...privateDocument, slug: "draft", status: "draft" }]);
  await client.query("UPDATE posts SET version = version + 1 WHERE slug = 'draft'");
  assert.deepEqual(await revisions(client, "draft"), []);
  assert.deepEqual((await db.execute(restoreRevisionQuery("draft", revision.id, 2))).rows, []);
  assert.deepEqual((await db.execute(deleteUnpublishedDraftQuery("draft", 1))).rows, []);
  assert.deepEqual((await db.execute(deleteUnpublishedDraftQuery("draft", 2))).rows, [{ slug: "draft" }]);

  await client.exec("ALTER TABLE post_revisions ADD CHECK (slug <> 'broken')");
  await assert.rejects(importRow(client, "broken", document, document), { code: "23514" });
  assert.deepEqual((await client.query("SELECT slug FROM posts WHERE slug = 'broken'")).rows, []);
});

test("upgrade archives the database publication and protects only ambiguous legacy drafts for review", async t => {
  const client = new PGlite();
  t.after(() => client.close());
  const migrations = readMigrationFiles({ migrationsFolder });
  async function apply(steps) {
    for (const step of steps) {
      await client.transaction(async tx => {
        for (const statement of step.sql) await tx.exec(statement);
      });
    }
  }
  await apply(migrations.slice(0, 2)); // database created by the original CMS
  const db = drizzle(client);
  await assert.rejects(importRepositoryPosts(db, [{ ...document, slug: "before-upgrade", status: "published" }]), /database migrations/);
  assert.deepEqual((await client.query("SELECT slug FROM posts")).rows, [], "finish schema checks before writing any posts");
  await importRow(client, "live", privateDocument, publicDocument, 4);
  await importRow(client, "known", document, document, 3);
  await client.query("INSERT INTO post_revisions (slug, document, created_at) VALUES ('known', $1, $2)", [document, publishedAt]);
  await importRow(client, "withdrawn", privateDocument, null, 2);
  await importRow(client, "never-edited", privateDocument, null);
  await apply(migrations.slice(2));

  assert.deepEqual(await revisions(client, "live"), [{ document: publicDocument, date: publishedAt }]);
  assert.deepEqual(await revisions(client, "known"), [{ document, date: publishedAt }]);
  assert.deepEqual((await client.query("SELECT draft, published, version FROM posts WHERE slug = 'live'")).rows,
    [{ draft: privateDocument, published: publicDocument, version: 4 }]);
  assert.deepEqual(await revisions(client, "withdrawn"), []);
  assert.deepEqual((await client.query("SELECT slug FROM post_history_reviews ORDER BY slug")).rows, [{ slug: "withdrawn" }]);
  assert.deepEqual((await importRepositoryPosts(db, [])).historyReviewSlugs, ["withdrawn"]);
  assert.deepEqual((await db.execute(deleteUnpublishedDraftQuery("withdrawn", 2))).rows, []);
  await assert.rejects(client.query("DELETE FROM posts WHERE slug = 'withdrawn'"), { code: "23503" });
  assert.deepEqual((await db.execute(deleteUnpublishedDraftQuery("never-edited", 1))).rows, [{ slug: "never-edited" }]);
});
