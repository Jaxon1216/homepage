import { sql } from 'drizzle-orm';

// Take the same parent locks for a KR edit and for a check-in. A competing archive
// either happens first (and prevents the write), or waits until this mutation commits.
/** @param {string} ownerId @param {import('drizzle-orm').SQL} objectiveId */
function writableObjective(ownerId, objectiveId) {
  return sql`SELECT o.id, o.cycle_id FROM okr_objectives o
    WHERE o.id = ${objectiveId} AND o.owner_id = ${ownerId} AND o.status <> 'archived'
      AND (o.cycle_id IS NULL OR EXISTS (SELECT 1 FROM okr_cycles c WHERE c.id = o.cycle_id
        AND c.owner_id = o.owner_id AND c.status = 'active' FOR UPDATE)) FOR UPDATE OF o`;
}

/** @param {string} krId */
function parentOfKr(krId) {
  return sql`(SELECT objective_id FROM okr_key_results WHERE id = ${krId}::uuid)`;
}

/** @param {string} ownerId @param {{objectiveId:string,title:string,metricType:string,unit:string,baselineValue:number,targetValue:number,currentValue:number,dueDate:string}} kr */
export function addKrQuery(ownerId, kr) {
  return sql`WITH parent AS (${writableObjective(ownerId, sql`${kr.objectiveId}::uuid`)}), added AS (
    INSERT INTO okr_key_results (objective_id,title,metric_type,unit,baseline_value,target_value,current_value,due_date)
    SELECT id,${kr.title},${kr.metricType},${kr.unit},${kr.baselineValue},${kr.targetValue},${kr.currentValue},${kr.dueDate}::date
    FROM parent RETURNING objective_id
  ) SELECT added.objective_id, parent.cycle_id FROM added JOIN parent ON parent.id = added.objective_id`;
}

/** @param {string} ownerId @param {string} krId @param {{title:string,unit:string,dueDate:string}} kr @param {boolean} archived */
export function editKrQuery(ownerId, krId, kr, archived) {
  return sql`WITH parent AS (${writableObjective(ownerId, parentOfKr(krId))})
    UPDATE okr_key_results kr SET title = ${kr.title}, unit = ${kr.unit}, due_date = ${kr.dueDate}::date, archived = ${archived}
    FROM parent WHERE kr.id = ${krId}::uuid AND kr.objective_id = parent.id
    RETURNING kr.objective_id, parent.cycle_id`;
}

/** @param {string} ownerId @param {string} krId @param {number} value @param {string} note @param {string|null} evidenceUrl */
export function checkInQuery(ownerId, krId, value, note, evidenceUrl) {
  return sql`WITH parent AS (${writableObjective(ownerId, parentOfKr(krId))}), changed AS (
    UPDATE okr_key_results kr SET current_value = ${value} FROM parent
    WHERE kr.id = ${krId}::uuid AND kr.objective_id = parent.id AND NOT kr.archived
      AND (kr.metric_type <> 'boolean' OR ${value}::double precision IN (0,1))
    RETURNING kr.id
  ), recorded AS (
    INSERT INTO okr_check_ins (key_result_id,value,note,evidence_url)
    SELECT id,${value},${note},${evidenceUrl} FROM changed RETURNING id
  ) SELECT recorded.id, parent.id AS objective_id, parent.cycle_id FROM recorded CROSS JOIN parent`;
}
