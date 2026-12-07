-- Take a stable view while classifying rows and installing the insert trigger.
LOCK TABLE posts, post_revisions IN SHARE ROW EXCLUSIVE MODE;
--> statement-breakpoint
CREATE TABLE "post_history_reviews" (
	"slug" text PRIMARY KEY NOT NULL
);
--> statement-breakpoint
ALTER TABLE "post_history_reviews" ADD CONSTRAINT "post_history_reviews_slug_posts_slug_fk" FOREIGN KEY ("slug") REFERENCES "public"."posts"("slug") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
-- Only a still-public database copy supplies evidence of the published text.
INSERT INTO post_revisions (slug, document, created_at)
SELECT p.slug, p.published, COALESCE(p.published_at, CURRENT_TIMESTAMP)
FROM posts AS p
WHERE p.published IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM post_revisions AS r WHERE r.slug = p.slug);
--> statement-breakpoint
-- Old withdrawals incremented version but cleared both publication fields.
-- Old edited drafts can look identical. Retain these rows for manual review.
INSERT INTO post_history_reviews (slug)
SELECT p.slug FROM posts AS p
WHERE p.published IS NULL AND p.version > 1
  AND NOT EXISTS (SELECT 1 FROM post_revisions AS r WHERE r.slug = p.slug);
--> statement-breakpoint
CREATE FUNCTION archive_inserted_publication() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO post_revisions (slug, document, created_at)
  VALUES (NEW.slug, NEW.published, COALESCE(NEW.published_at, CURRENT_TIMESTAMP));
  RETURN NEW;
END;
$$;
--> statement-breakpoint
-- AFTER INSERT fires for newly imported slugs only, including on concurrent retries.
-- Subsequent explicit publications already archive their versions in publishPostQuery.
CREATE TRIGGER archive_inserted_publication
AFTER INSERT ON posts FOR EACH ROW WHEN (NEW.published IS NOT NULL)
EXECUTE FUNCTION archive_inserted_publication();
