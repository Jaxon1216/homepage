import Link from "next/link";
import { mutateOkr } from "@/actions/okr";
import { keyResultProgress, localDate, progressForKeyResults, objectiveStatusLabels } from "@/lib/cms/okr";
import type { okrCheckIns, okrCycles, okrKeyResults, okrObjectives } from "@/lib/db/schema";
import { ActionForm } from "./ActionForm";
import { KeyResultFields } from "./KeyResultFields";
import { MonthInputs, ObjectiveMonthFields } from "./OkrMonthFields";
import { formatOkrRange } from "./okr-months";

type Objective = typeof okrObjectives.$inferSelect;
type Cycle = typeof okrCycles.$inferSelect;
type KeyResult = typeof okrKeyResults.$inferSelect;
type CheckIn = typeof okrCheckIns.$inferSelect;
type Dates = { startDate: string; endDate: string };

export function OkrProgress({ value }: { value: number | null }) {
  return <div className="space-y-1">
    <div className="flex justify-between gap-2 text-sm">
      <span className="admin-muted">完成进度</span><strong>{value === null ? "未设置" : Math.round(value) + "%"}</strong>
    </div>
    {value !== null && <progress aria-label="完成进度" value={value} max={100} />}
  </div>;
}

function ObjectiveEditor({ objective, cycle, dates }: { objective: Objective; cycle: Cycle | null; dates: Dates }) {
  return <details>
    <summary className="cursor-pointer admin-muted">编辑目标与状态</summary>
    <ActionForm action={mutateOkr.bind(null, cycle ? "objective" : "editStandalone")} className="space-y-3 mt-3" preserveInputs>
      {cycle && <input type="hidden" name="cycleId" value={cycle.id} />}
      <input type="hidden" name="objectiveId" value={objective.id} />
      <label>目标<input name="title" required maxLength={200} defaultValue={objective.title} /></label>
      <label>{cycle ? "分类" : "分类（可选）"}<input name="category" required={Boolean(cycle)} maxLength={80} defaultValue={objective.category} /></label>
      <label>描述<textarea name="description" maxLength={5000} defaultValue={objective.description} /></label>
      <label>状态<select name="status" defaultValue={objective.status}>
        {Object.entries(objectiveStatusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select></label>
      {cycle
        ? <ObjectiveMonthFields key={[cycle.startDate, cycle.endDate, objective.startDate, objective.endDate].join("/")}
            cycle={cycle} startDate={objective.startDate} endDate={objective.endDate} />
        : <MonthInputs key={dates.startDate + "/" + dates.endDate} initialStart={dates.startDate.slice(0, 7)} initialEnd={dates.endDate.slice(0, 7)} />}
    </ActionForm>
  </details>;
}

function KeyResultCard({ kr, history, writable, dates, today }: {
  kr: KeyResult; history: CheckIn[]; writable: boolean; dates: Dates | null; today: string;
}) {
  const progress = keyResultProgress(kr.metricType, kr.baselineValue, kr.targetValue, kr.currentValue);
  const overdue = progress !== null && progress < 100 && kr.dueDate < today;
  return <section className="min-w-0 border rounded-xl p-3 space-y-3">
    <div className="flex flex-wrap items-baseline justify-between gap-2">
      <h3 className="font-semibold break-words">{kr.title}</h3>
      <span className="admin-muted">{kr.archived ? "已归档" : overdue ? "逾期 " + kr.dueDate : "截止 " + kr.dueDate}</span>
    </div>
    <p className="admin-muted">{kr.metricType === "boolean"
      ? (kr.currentValue === 1 ? "已完成" : "未完成")
      : `${kr.currentValue} / ${kr.targetValue} ${kr.unit}（起点 ${kr.baselineValue}）`}</p>
    <OkrProgress value={progress} />
    {writable && !kr.archived && <details>
      <summary className="cursor-pointer text-sm font-semibold">记录进度 Check-in</summary>
      <ActionForm action={mutateOkr.bind(null, "checkIn")} label="记录" className="space-y-3 mt-3" preserveInputs>
        <div key={history[0]?.id ?? "initial"} className="space-y-3">
          <input type="hidden" name="keyResultId" value={kr.id} />
          <label>当前结果{kr.metricType === "boolean"
            ? <select name="value" defaultValue={String(kr.currentValue)}><option value="0">未完成</option><option value="1">已完成</option></select>
            : <input type="number" step="any" name="value" required defaultValue={kr.currentValue} />}</label>
          <label>成果、阻塞或下一步<textarea name="note" maxLength={5000} rows={2} /></label>
          <label>证据链接（可选）<input name="evidenceUrl" type="url" /></label>
        </div>
      </ActionForm>
    </details>}
    {writable && <details>
      <summary className="cursor-pointer admin-muted">编辑 KR</summary>
      <ActionForm action={mutateOkr.bind(null, "editKr")} className="space-y-3 mt-3" preserveInputs>
        <input type="hidden" name="keyResultId" value={kr.id} />
        <label>名称<input name="title" required maxLength={200} defaultValue={kr.title} /></label>
        <label>单位<input name="unit" maxLength={32} defaultValue={kr.unit} /></label>
        <label>截止日<input name="dueDate" type="date" min={dates?.startDate} max={dates?.endDate} defaultValue={kr.dueDate} required /></label>
        <label className="!flex items-center gap-2"><input type="checkbox" name="archived" defaultChecked={kr.archived} />归档该 KR</label>
      </ActionForm>
    </details>}
    {history.length > 0 && <details>
      <summary className="cursor-pointer admin-muted">历史 · {history.length} 次</summary>
      <div className="mt-2 space-y-2">{history.map(entry => <div className="border-l-2 pl-3 text-sm" key={entry.id}>
        <p>{entry.recordedAt.toLocaleString("zh-CN", { timeZone: "Asia/Shanghai" })} · <strong>
          {kr.metricType === "boolean" ? entry.value === 1 ? "已完成" : "未完成" : entry.value}</strong></p>
        {entry.note && <p className="whitespace-pre-wrap">{entry.note}</p>}
        {entry.evidenceUrl && <a href={entry.evidenceUrl} target="_blank" rel="noopener noreferrer" className="underline">成果证据</a>}
      </div>)}</div>
    </details>}
  </section>;
}

export function OkrObjectivePanel({ objective, cycle, keyResults, checkIns, focused = false }: {
  objective: Objective; cycle: Cycle | null; keyResults: KeyResult[]; checkIns: CheckIn[]; focused?: boolean;
}) {
  const startDate = objective.startDate ?? cycle?.startDate;
  const endDate = objective.endDate ?? cycle?.endDate;
  const dates = startDate && endDate ? { startDate, endDate } : null;
  const groupAllowsEdits = !cycle || cycle.status === "active";
  const writable = groupAllowsEdits && objective.status !== "archived";
  const today = localDate();

  return <article className="admin-panel space-y-4">
    <div className="flex flex-wrap items-baseline justify-between gap-2">
      <div className="min-w-0 space-y-1">
        {objective.category && <p className="admin-muted">{objective.category}</p>}
        {focused ? <h1 className="font-bold text-2xl break-words">{objective.title}</h1>
          : <h2 className="font-bold text-xl break-words"><Link href={"/admin/okr/objectives/" + objective.id}>{objective.title}</Link></h2>}
        {objective.description && <p className="text-sm whitespace-pre-wrap">{objective.description}</p>}
      </div>
      <span className="admin-muted">{objectiveStatusLabels[objective.status]}</span>
    </div>
    {dates && <p className="admin-muted">{objective.startDate ? "目标时间" : "沿用周期"} · {formatOkrRange(dates.startDate, dates.endDate)}</p>}
    {focused && cycle && <Link href={"/admin/okr/" + cycle.id} className="admin-muted underline">所属周期 · {cycle.title}</Link>}
    <OkrProgress value={progressForKeyResults(keyResults)} />
    {groupAllowsEdits && dates && <ObjectiveEditor objective={objective} cycle={cycle} dates={dates} />}
    <div className="space-y-3 border-t pt-3">
      <h2 className="font-semibold">关键结果（KR）</h2>
      {keyResults.length === 0 && <p className="admin-muted">还没有关键结果。</p>}
      {writable && dates && <details>
        <summary className="cursor-pointer text-sm font-semibold">+ 添加 KR</summary>
        <ActionForm action={mutateOkr.bind(null, "addKr")} className="space-y-3 mt-3" label="添加 KR" preserveInputs>
          <input type="hidden" name="objectiveId" value={objective.id} />
          <KeyResultFields key={keyResults.map(kr => kr.id).join("/") + dates.startDate + dates.endDate} {...dates} />
        </ActionForm>
      </details>}
      {keyResults.map(kr => <KeyResultCard key={kr.id} kr={kr} history={checkIns.filter(entry => entry.keyResultId === kr.id)}
        dates={dates} writable={writable && Boolean(dates)} today={today} />)}
    </div>
  </article>;
}
