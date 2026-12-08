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

const objectiveStatus = z.enum(["normal", "attention", "blocked", "closed", "archived"]);

export const objectiveInput = z.object({
  cycleId: id, title, category: z.string().trim().min(1).max(80), description: note,
  status: objectiveStatus.default("normal"),
  startMonth: optionalMonth, endMonth: optionalMonth,
}).refine((v) => Boolean(v.startMonth) === Boolean(v.endMonth), "请同时选择目标的开始和结束月份")
  .refine((v) => !v.startMonth || !v.endMonth || v.startMonth <= v.endMonth, "结束月份不能早于开始月份")
  .transform(({ startMonth, endMonth, ...fields }) => ({
    ...fields, startDate: startMonth ? startMonth + "-01" : null,
    endDate: endMonth ? monthEndDate(endMonth) : null,
  }));
const keyResultFields = z.object({
  title, metricType: z.enum(["number", "boolean"]), unit: z.string().max(32).default(""),
  baselineValue: z.coerce.number().finite(), targetValue: z.coerce.number().finite(), dueDate: date,
});
const distinctValues = (v: { metricType: string; baselineValue: number; targetValue: number }) =>
  v.metricType === "boolean" || v.baselineValue !== v.targetValue;
const valueError = "数值型起始值与目标值不能相同";
export const keyResultInput = keyResultFields.extend({ objectiveId: id }).refine(distinctValues, valueError);

const standaloneFields = z.object({
  title, category: z.string().trim().max(80).default("").transform(value => value || "未分类"),
  description: note, startMonth: month, endMonth: month,
});
const orderedMonths = (v: { startMonth: string; endMonth: string }) => v.startMonth <= v.endMonth;
function monthDates<T extends { startMonth: string; endMonth: string }>({ startMonth, endMonth, ...fields }: T) {
  return { ...fields, startDate: startMonth + "-01", endDate: monthEndDate(endMonth) };
}
const initialKrInput = keyResultFields.extend({ dueDate: z.union([date, z.literal("")]).default("") })
  .refine(distinctValues, valueError);
const initialKrs = z.string().default("[]").transform((value, ctx) => {
  try { return JSON.parse(value) as unknown; }
  catch { ctx.addIssue({ code: "custom", message: "关键结果列表格式无效" }); return z.NEVER; }
}).pipe(z.array(initialKrInput, { error: "关键结果必须是列表" }));

export const createOkrInput = standaloneFields.extend({ keyResults: initialKrs, requestId: z.uuidv4().optional() })
  .refine(orderedMonths, "结束月份不能早于开始月份").transform(monthDates)
  .transform(({ keyResults, ...objective }) => ({
    ...objective, keyResults: keyResults.map(kr => ({ ...kr, dueDate: kr.dueDate || objective.endDate })),
  })).refine(({ keyResults, startDate, endDate }) => keyResults.every(kr => kr.dueDate >= startDate && kr.dueDate <= endDate),
    "KR 截止日必须位于目标的时间范围内");
export const editStandaloneInput = standaloneFields.extend({ status: objectiveStatus })
  .refine(orderedMonths, "结束月份不能早于开始月份").transform(monthDates);
export const editKeyResultInput = z.object({ title, unit: z.string().max(32).default(""), dueDate: date });
export const checkInInput = z.object({
  keyResultId: id, value: z.coerce.number().finite(), note,
  evidenceUrl: z.union([z.url({ protocol: /^https?$/ }), z.literal("")]).optional(),
});
export const reviewInput = z.object({
  cycleId: id, periodStart: date, periodEnd: date, summary: z.string().trim().min(1).max(10000),
  blockers: note, nextActions: note,
}).refine((v) => v.periodStart <= v.periodEnd, "复盘周期无效");
