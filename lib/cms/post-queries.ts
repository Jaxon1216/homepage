import { sql } from "drizzle-orm";
import type { PostDocument } from "../db/schema";

/** Atomic compare-and-swap publication with history snapshot. */
export function publishPostQuery(slug: string, version: number, document: PostDocument, now: Date){
  return sql`
    WITH changed AS (
      UPDATE posts SET draft = ${JSON.stringify(document)}::jsonb,
        published = ${JSON.stringify(document)}::jsonb, published_at = ${now.toISOString()}::timestamptz,
        updated_at = ${now.toISOString()}::timestamptz, version = version + 1
      WHERE slug = ${slug} AND version = ${version}
      RETURNING slug, published
    )
    INSERT INTO post_revisions (slug, document)
    SELECT slug, published FROM changed
    RETURNING slug`;
}

export function withdrawPostQuery(slug: string, version: number) {
  return sql`
    UPDATE posts SET published = NULL, published_at = NULL, updated_at = now(), version = version + 1
    WHERE slug = ${slug} AND version = ${version}
    RETURNING version`;
}

export function restoreRevisionQuery(slug: string, revisionId: string, version: number) {
  return sql`
    UPDATE posts AS p SET draft = r.document, updated_at = now(), version = p.version + 1
    FROM post_revisions AS r
    WHERE p.slug = ${slug} AND p.version = ${version} AND r.slug = p.slug AND r.id = ${revisionId}::uuid
    RETURNING p.version`;
}

export function deleteUnpublishedDraftQuery(slug: string, version: number) {
  return sql`
    DELETE FROM posts AS p
    WHERE p.slug = ${slug} AND p.version = ${version} AND p.published IS NULL
      AND NOT EXISTS (SELECT 1 FROM post_revisions AS r WHERE r.slug = p.slug)
      AND NOT EXISTS (SELECT 1 FROM post_history_reviews AS h WHERE h.slug = p.slug)
    RETURNING p.slug`;
}

/** Changes current value and creates a history entry together, including ownership/state predicates. */
export function checkInQuery(ownerId:string, keyResultId:string, value:number, note:string, evidenceUrl:string|null){
  return sql`
    WITH changed AS (
      UPDATE okr_key_results AS kr SET current_value = ${value}
      FROM okr_objectives AS o JOIN okr_cycles AS c ON o.cycle_id = c.id
      WHERE kr.id = ${keyResultId}::uuid AND kr.objective_id = o.id
        AND c.owner_id = ${ownerId} AND c.status = 'active' AND o.status <> 'archived'
        AND NOT kr.archived AND (kr.metric_type <> 'boolean' OR ${value} IN (0,1))
      RETURNING kr.id
    )
    INSERT INTO okr_check_ins (key_result_id,value,note,evidence_url)
    SELECT id,${value},${note},${evidenceUrl} FROM changed
    RETURNING id`;
}
