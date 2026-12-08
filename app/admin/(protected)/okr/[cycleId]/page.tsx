import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { cycleDetail } from "@/lib/services/okr";
import { progressForKeyResults, objectiveProgress, localDate } from "@/lib/cms/okr";
import { mutateOkr } from "@/actions/okr";
import { ActionForm } from "@/components/admin/ActionForm";
import { CycleMonthFields, ObjectiveMonthFields } from "@/components/admin/OkrMonthFields";
import { OkrObjectivePanel, OkrProgress } from "@/components/admin/OkrObjectivePanel";
import { formatOkrRange } from "@/components/admin/okr-months";

const today=()=>localDate();

export default async function OkrDetail({params}:{params:Promise<{cycleId:string}>}){
  const admin=await requireAdmin();
  const {cycleId}=await params;
  const detail=await cycleDetail(admin.id,cycleId);
  if(!detail)notFound();
  const {cycle,objectives,keyResults,checkIns,reviews}=detail;
  const cycleDates = { startDate: cycle.startDate, endDate: cycle.endDate };
  const cycleRangeKey = cycle.startDate + "/" + cycle.endDate;
  const active=cycle.status==="active";
  const overall = objectiveProgress(objectives.filter(o => o.status !== "archived").map(o =>
    progressForKeyResults(keyResults.filter(kr => kr.objectiveId === o.id))));
  return <div className="space-y-6">
    <div className="flex flex-wrap justify-between items-start gap-3">
      <div><Link href="/admin/okr" className="admin-muted">← 我的 OKR</Link><h1 className="text-2xl font-bold">{cycle.title}</h1><p className="admin-muted">{formatOkrRange(cycle.startDate, cycle.endDate)} · {cycle.status==="active"?"进行中":cycle.status==="closed"?"已结束":"已归档"}</p></div>
      <a className="admin-secondary" href={"/api/admin/okr/export?cycleId="+cycle.id}>导出本周期</a>
    </div>
    <section className="admin-panel space-y-3"><OkrProgress value={overall}/><p className="admin-muted">{objectives.filter(o=>o.status!=="archived").length} 个目标 · {keyResults.filter(k=>!k.archived).length} 个关键结果 · {checkIns.length} 次进度记录</p>
      <details><summary className="cursor-pointer text-sm font-semibold">周期设置</summary><div className="mt-3 space-y-4">
        {active&&<ActionForm className="space-y-3" action={mutateOkr.bind(null,"editCycle")} label="保存周期" preserveInputs>
          <input type="hidden" name="cycleId" value={cycle.id}/><label>名称<input required name="title" defaultValue={cycle.title}/></label>
          <CycleMonthFields key={cycleRangeKey} currentMonth={cycle.startDate.slice(0, 7)} cycle={cycleDates} />
        </ActionForm>}
        <ActionForm action={mutateOkr.bind(null,"cycleStatus")} className="flex flex-wrap gap-2 items-end" label="更新状态" confirmMessage="确认变更周期状态？历史不会被删除。">
          <input type="hidden" name="cycleId" value={cycle.id}/><label>状态<select name="status" defaultValue={cycle.status}><option value="active">进行中</option><option value="closed">结束</option><option value="archived">归档</option></select></label>
        </ActionForm>
      </div></details>
    </section>
    {active&&<details className="admin-panel" open={objectives.length===0}><summary className="cursor-pointer font-semibold">+ 添加 Objective</summary>
      <ActionForm action={mutateOkr.bind(null,"objective")} label="添加目标" className="space-y-3 mt-4" preserveInputs>
        <div className="space-y-3" key={cycleRangeKey + "/" + objectives.length}>
          <input type="hidden" name="cycleId" value={cycle.id}/><label>目标<input required name="title" placeholder="明确想达到的结果"/></label><label>分类<input required name="category" placeholder="后端 / 英语 / 作品集…"/></label><label>描述<textarea name="description" rows={2}/></label>
          <ObjectiveMonthFields cycle={cycleDates} />
        </div>
      </ActionForm>
    </details>}
    {objectives.map(objective => <OkrObjectivePanel key={objective.id} objective={objective} cycle={cycle}
      keyResults={keyResults.filter(kr => kr.objectiveId === objective.id)} checkIns={checkIns} />)}
    <section className="admin-panel space-y-4"><h2 className="text-xl font-bold">复盘与周期总结</h2>
      {cycle.status!=="archived"&&<details open={reviews.length===0}><summary className="cursor-pointer font-semibold">+ 本周 / 周期复盘</summary>
        <ActionForm action={mutateOkr.bind(null,"review")} label="保存复盘" className="space-y-3 mt-3"><input type="hidden" name="cycleId" value={cycle.id}/><div className="grid sm:grid-cols-2 gap-2"><label>开始<input type="date" name="periodStart" min={cycle.startDate} max={cycle.endDate} required defaultValue={cycle.startDate}/></label><label>结束<input type="date" name="periodEnd" min={cycle.startDate} max={cycle.endDate} required defaultValue={today()<cycle.startDate?cycle.startDate:today()>cycle.endDate?cycle.endDate:today()}/></label></div><label>完成情况<textarea name="summary" required rows={3}/></label><label>偏差与阻塞<textarea name="blockers" rows={2}/></label><label>下周 1–3 个行动<textarea name="nextActions" rows={3}/></label></ActionForm>
      </details>}
      {reviews.map(r=><div className="border rounded-lg p-3 space-y-2" key={r.id}><h3 className="font-semibold">{r.periodStart} ～ {r.periodEnd}</h3><p className="whitespace-pre-wrap">{r.summary}</p>{r.blockers&&<p className="whitespace-pre-wrap text-sm">阻塞：{r.blockers}</p>}{r.nextActions&&<p className="whitespace-pre-wrap text-sm">行动：{r.nextActions}</p>}{cycle.status!=="archived"&&<details><summary className="admin-muted cursor-pointer">修订复盘</summary><ActionForm action={mutateOkr.bind(null,"review")} className="space-y-3 mt-3"><input type="hidden" name="cycleId" value={cycle.id}/><input type="hidden" name="periodStart" value={r.periodStart}/><input type="hidden" name="periodEnd" value={r.periodEnd}/><label>总结<textarea name="summary" required defaultValue={r.summary}/></label><label>阻塞<textarea name="blockers" defaultValue={r.blockers}/></label><label>行动<textarea name="nextActions" defaultValue={r.nextActions}/></label></ActionForm></details>}</div>)}
    </section>
  </div>;
}
