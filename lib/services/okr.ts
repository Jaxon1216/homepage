import "server-only";
import { and, asc, desc, eq, inArray, isNull, sql, type SQL } from "drizzle-orm";
import { getDb } from "../db";
import { okrCycles, okrObjectives, okrKeyResults, okrCheckIns, okrReviews } from "../db/schema";
import { addKrQuery, editKrQuery, checkInQuery } from "../cms/okr-queries.mjs";
import { cycleInput, editCycleInput, createOkrInput, editStandaloneInput, objectiveInput, keyResultInput, checkInInput, reviewInput, id } from "../validations/okr";
import type { z } from "zod";

export class OkrError extends Error {}
const fail = (message: string): never => { throw new OkrError(message); };

const scheduleErrors = new Map([
  ["okr_cycle_dates", "请检查周期的起止月份。"],
  ["okr_standalone_dates", "独立目标需要完整的起止月份。"],
  ["okr_objective_months", "目标需同时选择有序的开始和结束月份，也可全部留空以沿用周期。"],
  ["okr_objective_cycle_bounds", "目标的起止月份必须完整落在所属周期内。"],
  ["okr_kr_objective_bounds", "KR 截止日必须位于所属目标的时间范围内，请检查已有 KR。"],
  ["okr_review_cycle_bounds", "复盘的起止日期必须位于周期内。"],
]);

// The database checks the final schedule under the cycle lock, including archived children.
async function writeSchedule<T>(operation: PromiseLike<T>): Promise<T> {
  try {
    return await operation;
  } catch (error) {
    const cause = error instanceof Error ? error.cause ?? error : error;
    if (cause && typeof cause === "object" && "constraint" in cause && typeof cause.constraint === "string") {
      const message = scheduleErrors.get(cause.constraint);
      if (message) throw new OkrError(message);
    }
    throw error;
  }
}
export async function listCycles(ownerId: string) {
  return getDb().select().from(okrCycles).where(eq(okrCycles.ownerId, ownerId)).orderBy(desc(okrCycles.startDate));
}
export async function cycleDetail(ownerId: string, cycleId: string) {
  if (!id.safeParse(cycleId).success) return null;
  const db = getDb();
  const [cycle] = await db.select().from(okrCycles).where(and(eq(okrCycles.id,cycleId),eq(okrCycles.ownerId,ownerId))).limit(1);
  if (!cycle) return null;
  const [objectives, reviews] = await Promise.all([
    db.select().from(okrObjectives).where(eq(okrObjectives.cycleId,cycleId)).orderBy(asc(okrObjectives.createdAt)),
    db.select().from(okrReviews).where(eq(okrReviews.cycleId,cycleId)).orderBy(desc(okrReviews.periodStart)),
  ]);
  const keyResults = objectives.length ? await db.select().from(okrKeyResults).where(inArray(okrKeyResults.objectiveId,objectives.map(o=>o.id))).orderBy(asc(okrKeyResults.createdAt)) : [];
  const checkIns = keyResults.length ? await db.select().from(okrCheckIns).where(inArray(okrCheckIns.keyResultId,keyResults.map(k=>k.id))).orderBy(desc(okrCheckIns.recordedAt)) : [];
  return { cycle, objectives, keyResults, checkIns, reviews };
}
async function ownCycle(ownerId: string, cycleId: string, writable = true) {
  const [cycle] = await getDb().select().from(okrCycles).where(and(eq(okrCycles.ownerId,ownerId),eq(okrCycles.id,cycleId))).limit(1);
  if (!cycle) return fail("目标周期不存在。");
  if (writable && cycle.status !== "active") return fail("该周期已关闭或归档。");
  return cycle;
}
function groupBy<T>(rows: T[], group: (row: T) => string) {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const key = group(row);
    const existing = groups.get(key);
    if (existing) existing.push(row);
    else groups.set(key, [row]);
  }
  return groups;
}

async function objectiveSummaries(ownerId: string, filter?: SQL) {
  const db = getDb();
  const rows = await db.select({ objective: okrObjectives, cycle: okrCycles }).from(okrObjectives)
    .leftJoin(okrCycles, eq(okrObjectives.cycleId, okrCycles.id))
    .where(and(eq(okrObjectives.ownerId, ownerId), filter)).orderBy(desc(okrObjectives.createdAt), asc(okrObjectives.id));
  const keys = rows.length ? await db.select().from(okrKeyResults)
    .where(inArray(okrKeyResults.objectiveId, rows.map(row => row.objective.id)))
    .orderBy(asc(okrKeyResults.createdAt), asc(okrKeyResults.id)) : [];
  const byObjective = groupBy(keys, key => key.objectiveId);
  return rows.map(row => ({ ...row, keyResults: byObjective.get(row.objective.id) ?? [] }));
}
export function listObjectiveSummaries(ownerId: string) {
  return objectiveSummaries(ownerId);
}
async function withCheckIns(summaries: Awaited<ReturnType<typeof objectiveSummaries>>) {
  const keyIds = summaries.flatMap(row => row.keyResults.map(kr => kr.id));
  const checkIns = keyIds.length ? await getDb().select().from(okrCheckIns).where(inArray(okrCheckIns.keyResultId, keyIds))
    .orderBy(desc(okrCheckIns.recordedAt), asc(okrCheckIns.id)) : [];
  const owner = new Map(summaries.flatMap(row => row.keyResults.map(kr => [kr.id, row.objective.id] as const)));
  const byObjective = groupBy(checkIns, row => owner.get(row.keyResultId)!);
  return summaries.map(row => ({ ...row, checkIns: byObjective.get(row.objective.id) ?? [] }));
}
export async function objectiveDetail(ownerId: string, objectiveId: string) {
  if (!id.safeParse(objectiveId).success) return null;
  const details = await withCheckIns(await objectiveSummaries(ownerId, eq(okrObjectives.id, objectiveId)));
  return details[0] ?? null;
}
export async function listStandaloneObjectiveDetails(ownerId: string) {
  return withCheckIns(await objectiveSummaries(ownerId, isNull(okrObjectives.cycleId)));
}

type NewKeyResult = z.infer<typeof keyResultInput>;
function initialValues(kr: NewKeyResult) {
  const baseline = kr.metricType === "boolean" ? 0 : kr.baselineValue;
  return { ...kr, baselineValue: baseline, targetValue: kr.metricType === "boolean" ? 1 : kr.targetValue, currentValue: baseline };
}
export async function createStandalone(ownerId: string, input: z.infer<typeof createOkrInput>) {
  const db = getDb();
  const objectiveId = input.requestId ?? crypto.randomUUID();
  const keyResults = input.keyResults.map(kr => initialValues({ ...kr, objectiveId }));
  // Only a newly inserted O produces KRs. PostgreSQL runs both writes as one transaction.
  // Multi-row inserts share a timestamp; microsecond offsets preserve the submitted order.
  const result = await writeSchedule(db.execute(sql`
    WITH created AS (
      INSERT INTO okr_objectives (id, owner_id, title, category, description, start_date, end_date)
      VALUES (${objectiveId}::uuid, ${ownerId}, ${input.title}, ${input.category}, ${input.description},
              ${input.startDate}::date, ${input.endDate}::date)
      ON CONFLICT (id) DO NOTHING RETURNING id
    ), initial_results AS (
      INSERT INTO okr_key_results (objective_id, title, metric_type, unit, baseline_value, target_value, current_value, due_date, created_at)
      SELECT created.id, kr->>'title', kr->>'metricType', kr->>'unit', (kr->>'baselineValue')::float8,
             (kr->>'targetValue')::float8, (kr->>'currentValue')::float8, (kr->>'dueDate')::date,
             statement_timestamp() + (position - 1) * interval '1 microsecond'
      FROM created CROSS JOIN jsonb_array_elements(${JSON.stringify(keyResults)}::jsonb) WITH ORDINALITY AS input(kr, position)
    ) SELECT id FROM created`));
  if (!result.rows.length) {
    // A concurrent retry may have committed after the INSERT took its snapshot. Re-read
    // in a new statement and only acknowledge a matching, privately owned standalone O.
    const [existing] = await db.select({ id: okrObjectives.id }).from(okrObjectives).where(and(
      eq(okrObjectives.id, objectiveId), eq(okrObjectives.ownerId, ownerId), isNull(okrObjectives.cycleId),
    )).limit(1);
    if (!existing) return fail("创建请求已失效，请刷新后重试。");
  }
  return { objectiveId, cycleId: null };
}
export async function editStandalone(ownerId: string, objectiveId: string, input: z.infer<typeof editStandaloneInput>) {
  const rows = await writeSchedule(getDb().update(okrObjectives).set(input).where(and(
    eq(okrObjectives.id, objectiveId), eq(okrObjectives.ownerId, ownerId), isNull(okrObjectives.cycleId),
  )).returning({ id: okrObjectives.id }));
  if (!rows.length) fail("独立目标不存在。");
  return { objectiveId, cycleId: null };
}

export async function createCycle(ownerId: string, input: z.infer<typeof cycleInput>) {
  const [row] = await writeSchedule(
    getDb().insert(okrCycles).values({ ...input, ownerId }).returning({ id: okrCycles.id }),
  );
  return row.id;
}
export async function editCycle(ownerId: string, cycleId: string, input: z.infer<typeof editCycleInput>) {
  await ownCycle(ownerId, cycleId);
  // A title-only edit of a legacy cycle preserves its original day-level boundaries.
  await writeSchedule(
    getDb().update(okrCycles).set(input).where(and(eq(okrCycles.id, cycleId), eq(okrCycles.ownerId, ownerId))),
  );
}
export async function setCycleStatus(ownerId:string,cycleId:string,status:"active"|"closed"|"archived") {
  await ownCycle(ownerId,cycleId,false);
  await getDb().update(okrCycles).set({status}).where(and(eq(okrCycles.id,cycleId),eq(okrCycles.ownerId,ownerId)));
}
export async function saveObjective(ownerId: string, input: z.infer<typeof objectiveInput>, objectiveId?: string) {
  await ownCycle(ownerId, input.cycleId);
  const db = getDb();
  const rows = objectiveId
    ? await writeSchedule(db.update(okrObjectives).set(input).where(and(eq(okrObjectives.id, objectiveId),
      eq(okrObjectives.ownerId, ownerId), eq(okrObjectives.cycleId, input.cycleId))).returning({ id: okrObjectives.id }))
    : await writeSchedule(db.insert(okrObjectives).values({ ...input, ownerId }).returning({ id: okrObjectives.id }));
  if (!rows.length) return fail("目标不属于此周期。");
  return { objectiveId: rows[0].id, cycleId: input.cycleId };
}

async function mutateKr(query: SQL, unavailable: string) {
  const { rows } = await writeSchedule(getDb().execute<{ objective_id: string; cycle_id: string | null }>(query));
  if (!rows.length) return fail(unavailable);
  return { objectiveId: rows[0].objective_id, cycleId: rows[0].cycle_id };
}
export function addKeyResult(ownerId: string, input: NewKeyResult) {
  return mutateKr(addKrQuery(ownerId, initialValues(input)), "目标不存在、已归档或所属周期已关闭。");
}
export function editKeyResult(ownerId: string, keyResultId: string, input: Pick<NewKeyResult, "title" | "unit" | "dueDate">, archived: boolean) {
  return mutateKr(editKrQuery(ownerId, keyResultId, input, archived), "KR 不存在、目标已归档或所属周期已关闭。");
}
export function recordCheckIn(ownerId: string, input: z.infer<typeof checkInInput>) {
  return mutateKr(checkInQuery(ownerId, input.keyResultId, input.value, input.note, input.evidenceUrl || null),
    "无法记录进度，请检查 KR 状态。完成型 KR 的值仅可为 0 或 1。");
}
export async function saveReview(ownerId:string,input:z.infer<typeof reviewInput>){
  const cycle=await ownCycle(ownerId,input.cycleId,false);
  if(cycle.status==="archived")fail("已归档周期不可编辑复盘。");
  await writeSchedule(getDb().insert(okrReviews).values(input).onConflictDoUpdate({
    target: [okrReviews.cycleId, okrReviews.periodStart, okrReviews.periodEnd],
    set: { summary: input.summary, blockers: input.blockers, nextActions: input.nextActions, updatedAt: new Date() },
  }));
  return cycle.id;
}
