import "server-only";
import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";

function connect() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("Private OKR requires DATABASE_URL");
  return drizzle(neon(url));
}

let db: ReturnType<typeof connect> | undefined;
export function getDb() {
  return db ??= connect();
}
