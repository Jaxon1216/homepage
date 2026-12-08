export const objectiveStatusLabels = {
  normal: "正常", attention: "需关注", blocked: "受阻", closed: "已完成", archived: "已归档",
} as const;

/** Display progress only; the original measurements are retained in the database. */
export function keyResultProgress(metricType: "number" | "boolean", baseline: number, target: number, current: number) {
  if (metricType === "boolean") return current === 1 ? 100 : 0;
  if (![baseline, target, current].every(Number.isFinite) || baseline === target) return null;
  return Math.max(0, Math.min(100, (current - baseline) / (target - baseline) * 100));
}

export function objectiveProgress(progress: Array<number | null>) {
  const values = progress.filter((value): value is number => value !== null);
  return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
}

type KeyResultMeasure = {
  metricType: "number" | "boolean"; baselineValue: number; targetValue: number; currentValue: number; archived: boolean;
};

export function progressForKeyResults(keyResults: KeyResultMeasure[]) {
  return objectiveProgress(keyResults.filter(kr => !kr.archived).map(kr =>
    keyResultProgress(kr.metricType, kr.baselineValue, kr.targetValue, kr.currentValue)));
}

export function localDate(now = new Date()) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export function dateWithin(value: string, start: string, end: string) {
  return value >= start && value <= end;
}
