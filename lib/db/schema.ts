import { sql } from "drizzle-orm";
import { pgTable, text, jsonb, timestamp, boolean, uuid, integer, date, doublePrecision, index, uniqueIndex, unique, foreignKey, check } from "drizzle-orm/pg-core";

// Retain the retired CMS tables in the migration schema to preserve existing databases.
export const posts = pgTable("posts", {
  slug: text("slug").primaryKey(),
  version: integer("version").default(1).notNull(),
  draft: jsonb("draft").notNull(),
  published: jsonb("published"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  publishedAt: timestamp("published_at", { withTimezone: true }),
});

// Better Auth core schema (single GitHub administrator; no password login).
export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").default(false).notNull(),
  image: text("image"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});
export const session = pgTable("session", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  token: text("token").notNull().unique(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [index("session_user_id_idx").on(t.userId)]);
export const account = pgTable("account", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
  refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }),
  scope: text("scope"),
  idToken: text("id_token"),
  password: text("password"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [index("account_user_id_idx").on(t.userId), uniqueIndex("account_provider_identity").on(t.providerId, t.accountId)]);
export const verification = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [index("verification_identifier_idx").on(t.identifier)]);

export const postRevisions = pgTable("post_revisions", {
  id: uuid("id").defaultRandom().primaryKey(),
  slug: text("slug").notNull().references(() => posts.slug),
  document: jsonb("document").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [index("revisions_slug_idx").on(t.slug, t.createdAt)]);

// Pre-upgrade drafts whose original publication status cannot be reconstructed.
export const postHistoryReviews = pgTable("post_history_reviews", {
  slug: text("slug").primaryKey().references(() => posts.slug),
});

export const assets = pgTable("assets", {
  key: text("key").primaryKey(),
  contentType: text("content_type").notNull(),
  size: integer("size").notNull(),
  ownerId: text("owner_id").notNull().references(() => user.id),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const okrCycles = pgTable("okr_cycles", {
  id: uuid("id").defaultRandom().primaryKey(),
  ownerId: text("owner_id").notNull().references(() => user.id),
  title: text("title").notNull(),
  periodType: text("period_type", { enum: ["month", "quarter", "multi_month"] }).notNull(),
  startDate: date("start_date").notNull(),
  endDate: date("end_date").notNull(),
  status: text("status", { enum: ["active", "closed", "archived"] }).default("active").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [
  index("okr_cycles_owner_idx").on(t.ownerId),
  unique("okr_cycles_id_owner_unique").on(t.id, t.ownerId),
  check("okr_cycle_dates", sql`${t.startDate} <= ${t.endDate} AND
    (${t.periodType} <> 'multi_month' OR (EXTRACT(DAY FROM ${t.startDate}) = 1 AND EXTRACT(DAY FROM (${t.endDate} + 1)) = 1))`),
]);
export const okrObjectives = pgTable("okr_objectives", {
  id: uuid("id").defaultRandom().primaryKey(),
  ownerId: text("owner_id").notNull().references(() => user.id),
  cycleId: uuid("cycle_id"),
  startDate: date("start_date"),
  endDate: date("end_date"),
  title: text("title").notNull(),
  category: text("category").notNull(),
  description: text("description").default("").notNull(),
  status: text("status", { enum: ["normal", "attention", "blocked", "closed", "archived"] }).default("normal").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [
  index("okr_objectives_cycle_idx").on(t.cycleId),
  index("okr_objectives_owner_idx").on(t.ownerId),
  foreignKey({ name: "okr_objectives_cycle_owner_fk", columns: [t.cycleId, t.ownerId],
    foreignColumns: [okrCycles.id, okrCycles.ownerId] }),
  check("okr_standalone_dates", sql`${t.cycleId} IS NOT NULL OR (${t.startDate} IS NOT NULL AND ${t.endDate} IS NOT NULL)`),
  check("okr_objective_months", sql`(${t.startDate} IS NULL AND ${t.endDate} IS NULL) OR
    (${t.startDate} IS NOT NULL AND ${t.endDate} IS NOT NULL AND ${t.startDate} <= ${t.endDate}
     AND EXTRACT(DAY FROM ${t.startDate}) = 1 AND EXTRACT(DAY FROM (${t.endDate} + 1)) = 1)`),
]);
export const okrKeyResults = pgTable("okr_key_results", {
  id: uuid("id").defaultRandom().primaryKey(),
  objectiveId: uuid("objective_id").notNull().references(() => okrObjectives.id),
  title: text("title").notNull(),
  metricType: text("metric_type", { enum: ["number", "boolean"] }).notNull(),
  unit: text("unit").default("").notNull(),
  baselineValue: doublePrecision("baseline_value").default(0).notNull(),
  targetValue: doublePrecision("target_value").default(1).notNull(),
  currentValue: doublePrecision("current_value").default(0).notNull(),
  dueDate: date("due_date").notNull(),
  archived: boolean("archived").default(false).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [index("okr_kr_objective_idx").on(t.objectiveId)]);
export const okrCheckIns = pgTable("okr_check_ins", {
  id: uuid("id").defaultRandom().primaryKey(),
  keyResultId: uuid("key_result_id").notNull().references(() => okrKeyResults.id),
  value: doublePrecision("value").notNull(),
  note: text("note").default("").notNull(),
  evidenceUrl: text("evidence_url"),
  recordedAt: timestamp("recorded_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [index("okr_checkins_kr_idx").on(t.keyResultId, t.recordedAt)]);
export const okrReviews = pgTable("okr_reviews", {
  id: uuid("id").defaultRandom().primaryKey(),
  cycleId: uuid("cycle_id").notNull().references(() => okrCycles.id),
  periodStart: date("period_start").notNull(),
  periodEnd: date("period_end").notNull(),
  summary: text("summary").notNull(),
  blockers: text("blockers").default("").notNull(),
  nextActions: text("next_actions").default("").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [uniqueIndex("okr_review_period_idx").on(t.cycleId, t.periodStart, t.periodEnd)]);

// Historical CMS data. Public pages read their content from the repository.
export const siteContent = pgTable("site_content", {
  key: text("key", { enum: ["projects", "friends", "reading"] }).primaryKey(),
  document: jsonb("document").notNull(),
  version: integer("version").default(1).notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});
