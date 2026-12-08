"use client";

import { useState } from "react";
import { completeMonthsInCycle, formatOkrRange, isWholeMonthRange } from "./okr-months";

type Range = { startDate: string; endDate: string };

export function MonthInputs({ initialStart, initialEnd, min, max, onRangeChange }: {
  initialStart: string; initialEnd: string; min?: string; max?: string;
  onRangeChange?: (start: string, end: string) => void;
}) {
  const [start, setStart] = useState(initialStart);
  const [end, setEnd] = useState(initialEnd);
  return <div className="grid sm:grid-cols-2 gap-3">
    <label>开始月份<input type="month" name="startMonth" required min={min} max={max} value={start}
      onChange={event => {
        const next = event.target.value;
        setStart(next);
        const nextEnd = next && end < next ? next : end;
        setEnd(nextEnd);
        onRangeChange?.(next, nextEnd);
      }} /></label>
    <label>结束月份<input type="month" name="endMonth" required min={start || min} max={max} value={end}
      onChange={event => {
        setEnd(event.target.value);
        onRangeChange?.(start, event.target.value);
      }} /></label>
  </div>;
}

export function CycleMonthFields({ currentMonth, cycle }: { currentMonth: string; cycle?: Range }) {
  const legacy = cycle && !isWholeMonthRange(cycle.startDate, cycle.endDate);
  const [changeLegacy, setChangeLegacy] = useState(false);
  return <>
    {legacy && <div className="space-y-1">
      <p className="admin-muted">原周期为 {formatOkrRange(cycle.startDate, cycle.endDate)}。仅修改名称会保留原日期。</p>
      <label className="!flex items-center gap-2"><input type="checkbox" checked={changeLegacy}
        onChange={event => setChangeLegacy(event.target.checked)} />调整为整月</label>
    </div>}
    {(!legacy || changeLegacy) && <MonthInputs initialStart={cycle?.startDate.slice(0, 7) ?? currentMonth}
      initialEnd={cycle?.endDate.slice(0, 7) ?? currentMonth} />}
  </>;
}

export function ObjectiveMonthFields({ cycle, startDate, endDate }: {
  cycle: Range; startDate?: string | null; endDate?: string | null;
}) {
  const bounds = completeMonthsInCycle(cycle.startDate, cycle.endDate);
  const [custom, setCustom] = useState(Boolean(startDate && endDate));
  return <div className="space-y-2">
    <label>目标时间<select value={custom ? "custom" : "cycle"} onChange={event => setCustom(event.target.value === "custom")}>
      <option value="cycle">沿用周期（{formatOkrRange(cycle.startDate, cycle.endDate)}）</option>
      <option value="custom" disabled={!bounds}>自定义月份</option>
    </select></label>
    {!bounds && <p className="admin-muted">此周期内没有完整自然月，目标沿用周期日期。</p>}
    {custom && bounds && <MonthInputs initialStart={startDate?.slice(0, 7) ?? bounds.first}
      initialEnd={endDate?.slice(0, 7) ?? bounds.last} min={bounds.first} max={bounds.last} />}
  </div>;
}
