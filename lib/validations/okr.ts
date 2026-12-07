import { z } from "zod";
import { monthEndDate } from "../cms/months.mjs";
export const id = z.uuid();
const date = z.iso.date();
const title = z.string().trim().min(1).max(200);
const note = z.string().max(5000).default("");
const month = z.string({ error: "请选择月份" })
  .regex(/^(?!0000)\d{4}-(0[1-9]|1[0-2])$/, "请选择有效的月份");
const optionalMonth = z.union([month, z.literal("")]).optional();

function periodType(startMonth: string, endMonth: string): "month" | "quarter" | "multi_month" {
  if (startMonth === endMonth) return "month";
  const first = Number(startMonth.slice(5));
  const last = Number(endMonth.slice(5));
  const sameYear = startMonth.slice(0, 4) === endMonth.slice(0, 4);
  if (sameYear && first % 3 === 1 && last === first + 2) return "quarter";
  return "multi_month";
}

export const cycleInput = z.object({
  title, startMonth: month, endMonth: month,
}).refine((v) => v.startMonth <= v.endMonth, "结束月份不能早于开始月份")
  .transform(({ title, startMonth, endMonth }) => ({
    title, periodType: periodType(startMonth, endMonth),
    startDate: startMonth + "-01", endDate: monthEndDate(endMonth),
  }));

// Older cycles may start or end mid-month. A rename must preserve their exact dates.
export const editCycleInput = z.union([
  cycleInput,
  z.object({ title, startMonth: z.never().optional(), endMonth: z.never().optional() })
    .transform(({ title }) => ({ title })),
], { error: "请选择完整且有序的起止月份" });

export const objectiveInput = z.object({
  cycleId: id, title, category: z.string().trim().min(1).max(80), description: note,
  status: z.enum(["normal", "attention", "blocked", "closed", "archived"]).default("normal"),
  startMonth: optionalMonth, endMonth: optionalMonth,
}).refine((v) => Boolean(v.startMonth) === Boolean(v.endMonth), "请同时选择目标的开始和结束月份")
  .refine((v) => !v.startMonth || !v.endMonth || v.startMonth <= v.endMonth, "结束月份不能早于开始月份")
  .transform(({ startMonth, endMonth, ...fields }) => ({
    ...fields, startDate: startMonth ? startMonth + "-01" : null,
    endDate: endMonth ? monthEndDate(endMonth) : null,
  }));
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
