import "server-only";
import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import * as schema from "./schema";

export function cmsEnabled() {
  return process.env.CMS_ENABLED === "true";
}

function connect() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("CMS requires DATABASE_URL");
  return drizzle(neon(url), { schema });
}

let db: ReturnType<typeof connect> | undefined;
export function getDb() {
  return db ??= connect();
}
