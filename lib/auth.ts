import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { github } from "better-auth/social-providers";
import { and, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cmsEnabled, getDb } from "./db";
import * as schema from "./db/schema";

const required = ["DATABASE_URL", "BETTER_AUTH_URL", "BETTER_AUTH_SECRET", "GITHUB_CLIENT_ID", "GITHUB_CLIENT_SECRET", "ADMIN_GITHUB_ID"] as const;
export function authConfigured() {
  return cmsEnabled() && required.every((key) => Boolean(process.env[key]?.trim()))
    && (process.env.BETTER_AUTH_SECRET?.length ?? 0) >= 32
    && /^\d+$/.test(process.env.ADMIN_GITHUB_ID ?? "");
}
function makeAuth() {
  if (!authConfigured()) throw new Error("CMS authentication is not configured");
  const clientId = process.env.GITHUB_CLIENT_ID!;
  const clientSecret = process.env.GITHUB_CLIENT_SECRET!;
  const adminId = process.env.ADMIN_GITHUB_ID!;
  const provider = github({ clientId, clientSecret });
  return betterAuth({
    baseURL: process.env.BETTER_AUTH_URL!,
    secret: process.env.BETTER_AUTH_SECRET!,
    database: drizzleAdapter(getDb(), { provider: "pg", schema, transaction: false }),
    emailAndPassword: { enabled: false },
    account: { accountLinking: { enabled: false }, encryptOAuthTokens: true },
    socialProviders: {
      github: {
        clientId, clientSecret,
        // Enforce the provider-side immutable identity before a session can be issued.
        getUserInfo: async (tokens) => {
          const info = await provider.getUserInfo(tokens);
          return info && String(info.data?.id) === adminId ? info : null;
        },
      },
    },
  });
}
let instance: ReturnType<typeof makeAuth> | undefined;
export function getAuth() { return instance ??= makeAuth(); }

export async function getAdmin() {
  if (!authConfigured()) return null;
  const session = await getAuth().api.getSession({ headers: await headers() });
  if (!session) return null;
  // Recheck authorization on every data operation, including existing sessions.
  const [identity] = await getDb().select({ id: schema.account.id }).from(schema.account)
    .where(and(eq(schema.account.userId, session.user.id), eq(schema.account.providerId, "github"),
      eq(schema.account.accountId, process.env.ADMIN_GITHUB_ID!))).limit(1);
  return identity ? session.user : null;
}

export async function requireAdmin() {
  const admin = await getAdmin();
  if (!admin) redirect("/admin/login");
  return admin;
}
