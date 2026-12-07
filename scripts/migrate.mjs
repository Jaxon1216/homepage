import { neon } from "@neondatabase/serverless";
import { readMigrationFiles } from "drizzle-orm/migrator";

const migrations = readMigrationFiles({ migrationsFolder: "./drizzle" });
console.log("Versioned migration timestamps:", migrations.map(m => m.folderMillis).join(", "));
if (!process.argv.includes("--apply")) {
  console.log("Dry-run only. Set CMS_MIGRATE_DATABASE_URL explicitly, verify the target and back up before --apply.");
} else {
  const url = process.env.CMS_MIGRATE_DATABASE_URL;
  if (!url) throw new Error("CMS_MIGRATE_DATABASE_URL is required.");
  const client = neon(url);
  // Neon HTTP migrator versions may execute statements sequentially. Make each
  // migration and its journal entry one database transaction instead.
  await client.transaction([
    client.query("CREATE SCHEMA IF NOT EXISTS drizzle"),
    client.query("CREATE TABLE IF NOT EXISTS drizzle.__drizzle_migrations (id SERIAL PRIMARY KEY, hash TEXT NOT NULL, created_at BIGINT)"),
  ]);
  const history = await client.query("SELECT hash, created_at FROM drizzle.__drizzle_migrations ORDER BY created_at");
  if (history.length > migrations.length || history.some((row, index) => row.hash !== migrations[index]?.hash || Number(row.created_at) !== migrations[index]?.folderMillis)) {
    throw new Error("Database migration history differs from the repository. Stop and investigate.");
  }
  for (const migration of migrations.slice(history.length)) {
    await client.transaction([
      client.query("SELECT pg_advisory_xact_lock(1693587719)"),
      ...migration.sql.filter(stmt => stmt.trim()).map(stmt => client.query(stmt)),
      client.query("INSERT INTO drizzle.__drizzle_migrations (hash, created_at) VALUES ($1, $2)",[migration.hash,migration.folderMillis]),
    ]);
    console.log("Applied migration:", migration.folderMillis);
  }
  console.log("Migration complete.");
}
