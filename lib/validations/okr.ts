import { z } from "zod";
export const id = z.uuid();
const date = z.iso.date();
const title = z.string().trim().min(1).max(200);
const note = z.string().max(5000).default("");
export const cycleInput = z.object({
  title, periodType: z.enum(["month", "quarter"]), startDate: date, endDate: date,
}).refine((v) => v.startDate <= v.endDate, "结束日期不能早于开始日期");
export const objectiveInput = z.object({
  cycleId: id, title, category: z.string().trim().min(1).max(80), description: note,
  status: z.enum(["normal", "attention", "blocked", "closed", "archived"]).default("normal"),
});
export const keyResultInput = z.object({
  objectiveId: id, title, metricType: z.enum(["number", "boolean"]),
  unit: z.string().max(32).default(""), baselineValue: z.coerce.number().finite(),
  targetValue: z.coerce.number().finite(), dueDate: date,
}).refine((v) => v.metricType === "boolean" || v.baselineValue !== v.targetValue, "数值型起始值与目标值不能相同");
export const editKeyResultInput = z.object({ title, unit: z.string().max(32).default(""), dueDate: date });
export const checkInInput = z.object({
  keyResultId: id, value: z.coerce.number().finite(), note,
  evidenceUrl: z.union([z.url({ protocol: /^https?$/ }), z.literal("")]).optional(),
});
export const reviewInput = z.object({
  cycleId: id, periodStart: date, periodEnd: date, summary: z.string().trim().min(1).max(10000),
  blockers: note, nextActions: note,
}).refine((v) => v.periodStart <= v.periodEnd, "复盘周期无效");
