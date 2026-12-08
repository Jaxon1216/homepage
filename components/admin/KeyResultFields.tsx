"use client";

import { useState } from "react";

export function KeyResultFields({ prefix = "", startDate, endDate, inheritDeadline = false }: {
  prefix?: string;
  startDate?: string;
  endDate?: string;
  inheritDeadline?: boolean;
}) {
  const [metricType, setMetricType] = useState("number");
  const numeric = metricType === "number";
  return <>
    <label>关键结果<input name={prefix + "title"} required maxLength={200} /></label>
    <div className="grid gap-3 sm:grid-cols-2">
      <label>指标类型<select name={prefix + "metricType"} value={metricType} onChange={event => setMetricType(event.target.value)}>
        <option value="number">数值型</option><option value="boolean">完成型</option>
      </select></label>
      <label>{inheritDeadline ? "截止日（可选）" : "截止日"}
        <input name={prefix + "dueDate"} type="date" min={startDate} max={endDate}
          defaultValue={inheritDeadline ? "" : endDate} required={!inheritDeadline} />
        {inheritDeadline && <span className="admin-muted">留空时沿用目标结束日。</span>}
      </label>
    </div>
    <div hidden={!numeric}>
      <div className="grid gap-3 sm:grid-cols-3">
        <label>起始值<input name={prefix + "baselineValue"} type="number" step="any" defaultValue={0} required disabled={!numeric} /></label>
        <label>目标值<input name={prefix + "targetValue"} type="number" step="any" defaultValue={1} required disabled={!numeric} /></label>
        <label>单位（可选）<input name={prefix + "unit"} maxLength={32} placeholder="篇、次、小时" disabled={!numeric} /></label>
      </div>
    </div>
    {!numeric && <>
      <input type="hidden" name={prefix + "baselineValue"} value="0" />
      <input type="hidden" name={prefix + "targetValue"} value="1" />
    </>}
  </>;
}
