import "server-only";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { getDb } from "../db";
import { okrCycles, okrObjectives, okrKeyResults, okrCheckIns, okrReviews } from "../db/schema";
import { checkInQuery } from "../cms/post-queries";
import { cycleInput, editCycleInput, objectiveInput, keyResultInput, checkInInput, reviewInput, id } from "../validations/okr";
import type { z } from "zod";

export class OkrError extends Error {}
const fail = (message: string): never => { throw new OkrError(message); };

const scheduleErrors = new Map([
  ["okr_cycle_dates", "请检查周期的起止月份。"],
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
async function ownObjective(ownerId: string, objectiveId: string, writable = true) {
  const [row] = await getDb().select({ objective: okrObjectives, cycle: okrCycles }).from(okrObjectives)
    .innerJoin(okrCycles,eq(okrObjectives.cycleId,okrCycles.id))
    .where(and(eq(okrObjectives.id,objectiveId),eq(okrCycles.ownerId,ownerId))).limit(1);
  if (!row) return fail("目标不存在。");
  if (writable && (row.cycle.status !== "active" || row.objective.status === "archived")) return fail("目标已归档或周期已关闭。");
  return row;
}
async function ownKr(ownerId:string, keyResultId:string, writable=true) {
  const [row] = await getDb().select({ kr:okrKeyResults, objective:okrObjectives, cycle:okrCycles }).from(okrKeyResults)
    .innerJoin(okrObjectives,eq(okrKeyResults.objectiveId,okrObjectives.id)).innerJoin(okrCycles,eq(okrObjectives.cycleId,okrCycles.id))
    .where(and(eq(okrKeyResults.id,keyResultId),eq(okrCycles.ownerId,ownerId))).limit(1);
  if(!row)return fail("KR 不存在。");
  if(writable&&(row.kr.archived||row.objective.status==="archived"||row.cycle.status!=="active"))return fail("KR 已归档或周期已关闭。");
  return row;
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
export async function saveObjective(ownerId:string,input:z.infer<typeof objectiveInput>,objectiveId?:string){
  await ownCycle(ownerId,input.cycleId);
  if (objectiveId) {
    const row = await ownObjective(ownerId, objectiveId, false);
    if (row.cycle.id !== input.cycleId) fail("目标不属于此周期。");
    await writeSchedule(getDb().update(okrObjectives).set(input).where(eq(okrObjectives.id, objectiveId)));
  } else {
    await writeSchedule(getDb().insert(okrObjectives).values(input));
  }
  return input.cycleId;
}
export async function addKeyResult(ownerId:string,input:z.infer<typeof keyResultInput>){
  const {cycle}=await ownObjective(ownerId,input.objectiveId);
  const baseline=input.metricType==="boolean"?0:input.baselineValue;
  const target=input.metricType==="boolean"?1:input.targetValue;
  await writeSchedule(getDb().insert(okrKeyResults).values({
    ...input, baselineValue: baseline, targetValue: target, currentValue: baseline,
  }));
  return cycle.id;
}
export async function editKeyResult(ownerId:string,keyResultId:string,input:Pick<z.infer<typeof keyResultInput>,"title"|"unit"|"dueDate">,archived:boolean){
  const {cycle,objective}=await ownKr(ownerId,keyResultId,false);
  if(cycle.status!=="active"||objective.status==="archived")fail("周期或目标已归档。");
  await writeSchedule(getDb().update(okrKeyResults).set({ ...input, archived }).where(eq(okrKeyResults.id, keyResultId)));
  return cycle.id;
}
export async function recordCheckIn(ownerId:string,input:z.infer<typeof checkInInput>){
  const {kr,cycle}=await ownKr(ownerId,input.keyResultId);
  if(kr.metricType==="boolean"&&![0,1].includes(input.value))fail("完成型 KR 只能选择已完成或未完成。");
  const result=await getDb().execute(checkInQuery(ownerId,kr.id,input.value,input.note,input.evidenceUrl||null));
  if(!result.rows.length)fail("KR 状态已变化，请刷新后重试。");
  return cycle.id;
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
