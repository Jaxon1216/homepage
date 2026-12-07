import { monthEndDate } from "../../lib/cms/months.mjs";

export function isWholeMonthRange(startDate: string, endDate: string) {
  return startDate.endsWith("-01") && endDate === monthEndDate(endDate.slice(0, 7));
}

export function formatOkrRange(startDate: string, endDate: string) {
  if (!isWholeMonthRange(startDate, endDate)) return startDate + " ～ " + endDate;
  const startMonth = startDate.slice(0, 7);
  const endMonth = endDate.slice(0, 7);
  return startMonth === endMonth ? startMonth : startMonth + " ～ " + endMonth;
}

function adjacentMonth(month: string, offset: number) {
  const date = new Date(month + "-01T00:00:00Z");
  date.setUTCMonth(date.getUTCMonth() + offset);
  return date.toISOString().slice(0, 7);
}

export function completeMonthsInCycle(startDate: string, endDate: string) {
  const start = startDate.slice(0, 7);
  const end = endDate.slice(0, 7);
  if (start === end && !isWholeMonthRange(startDate, endDate)) return null;
  const first = startDate.endsWith("-01") ? start : adjacentMonth(start, 1);
  const last = endDate === monthEndDate(end) ? end : adjacentMonth(end, -1);
  return first <= last ? { first, last } : null;
}
